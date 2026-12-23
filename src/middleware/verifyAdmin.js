import { requireRole } from "./verifyToken.js";
import { ROLES } from "../utils/constants.js";

/** Allows only authenticated ADMIN users. Must run after verifyToken. */
export const verifyAdmin = requireRole(ROLES.ADMIN);

export default verifyAdmin;
