import { requireRole } from "./verifyToken.js";
import { ROLES } from "../utils/constants.js";

/** Allows only authenticated CUSTOMER users. Must run after verifyToken. */
export const verifyCustomer = requireRole(ROLES.CUSTOMER);

export default verifyCustomer;
