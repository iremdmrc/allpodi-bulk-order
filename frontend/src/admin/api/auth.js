import { adminGet, adminPost } from "./adminClient";

export const login = (email, password) => adminPost("/admin/auth/login", { email, password });
// Creates an ADMIN account. The server needs ADMIN_INVITE_CODE and the same code here.
export const registerStaff = (body) => adminPost("/admin/auth/register", body);
export const logout = () => adminPost("/admin/auth/logout");
export const me = () => adminGet("/admin/auth/me");
