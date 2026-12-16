import { SetMetadata } from '@nestjs/common';

import { CUSTOMER_SCOPED_KEY } from '../constants/auth-metadata.constants';

/**
 * Cho phép tài khoản khách thuần (CONSIGNEE/AGENT đã gắn chủ hàng) gọi endpoint.
 *
 * Chỉ gắn khi service đã tự lọc dữ liệu theo `actor.consigneeId`
 * (đọc và ghi), để khách không thấy hoặc sửa dữ liệu của chủ hàng khác.
 * Endpoint không gắn decorator này luôn chặn tài khoản khách thuần,
 * kể cả khi quản trị viên gán thêm quyền cho vai trò khách.
 */
export const CustomerScoped = () => SetMetadata(CUSTOMER_SCOPED_KEY, true);
