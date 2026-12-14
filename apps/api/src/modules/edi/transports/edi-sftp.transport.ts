import { Injectable } from '@nestjs/common';
import SftpClient from 'ssh2-sftp-client';
import { posix } from 'node:path';
import { getEdiDeliveryTimeoutMs } from './edi-delivery-timeout';

import {
  EdiDeliveryInput,
  EdiDeliveryResult,
  EdiTransportClient,
} from './edi-transport.interface';

@Injectable()
export class EdiSftpTransport implements EdiTransportClient {
  async deliver(input: EdiDeliveryInput): Promise<EdiDeliveryResult> {
    const url = new URL(input.routing.partnerTarget);

    if (url.protocol !== 'sftp:') {
      throw new Error('EDI SFTP partnerTarget must use sftp://.');
    }

    const credentialRef = input.routing.credentialRef;

    if (!credentialRef) {
      throw new Error('EDI SFTP credentialRef is required.');
    }

    const rawSecret = process.env[credentialRef];

    if (!rawSecret) {
      throw new Error(
        `EDI SFTP credential ${credentialRef} is not configured.`,
      );
    }

    const credential = this.parseCredential(rawSecret);

    const fileName = `${input.messageType}_${input.messageId}.json`;
    const directory = url.pathname || '/';
    const finalPath = posix.join(directory, fileName);
    const temporaryPath = `${finalPath}.part`;

    const client = new SftpClient();
    const timeoutMs = getEdiDeliveryTimeoutMs(input.routing.timeoutMs);
    const timeoutError = new Error(`EDI SFTP delivery exceeded ${timeoutMs}ms.`);
    let expired = false;
    const assertActive = () => {
      if (expired) throw timeoutError;
    };
    let timeout!: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => {
        expired = true;
        // Do not let a stuck disconnect extend the lease. Late upload completion
        // must check expired before it can publish the temporary file.
        void client.end().catch(() => undefined);
        reject(timeoutError);
      }, timeoutMs);
    });

    const delivery = (async () => {
      try {
        await client.connect({
          host: url.hostname,
          port: url.port ? Number(url.port) : 22,
          username: decodeURIComponent(url.username),
          ...credential,
          readyTimeout: timeoutMs,
        });
        assertActive();

        // A previously published file is the same idempotent delivery.
        const existing = await client.exists(finalPath);
        assertActive();

        if (existing) {
          return { externalReference: finalPath };
        }

        const body = Buffer.from(JSON.stringify(input.payload), 'utf8');

        await client.put(body, temporaryPath);
        assertActive();
        await client.rename(temporaryPath, finalPath);
        assertActive();

        return { externalReference: finalPath };
      } finally {
        await client.end().catch(() => undefined);
      }
    })();

    try {
      return await Promise.race([delivery, deadline]);
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseCredential(raw: string): {
    password?: string;
    privateKey?: string;
    passphrase?: string;
  } {
    try {
      const value = JSON.parse(raw) as {
        password?: string;
        privateKey?: string;
        passphrase?: string;
      };

      return value;
    } catch {
      return {
        password: raw,
      };
    }
  }
}
