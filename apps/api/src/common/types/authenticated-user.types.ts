export interface AuthenticatedUser {
  id: string;

  icdId: string;

  sessionId: string;

  name: string;

  email: string;

  roleCodes: string[];

  permissionCodes: string[];

  /** FK to Consignee; populated for CONSIGNEE/AGENT users, null for all other roles. */
  consigneeId: string | null;
}

export interface AuthenticatedRequest {
  headers: {
    authorization?: string | string[];
  };

  user?: AuthenticatedUser;
}
