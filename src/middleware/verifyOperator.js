import { requireRole } from "./verifyToken.js";
import { ROLES } from "../utils/constants.js";

/** Allows only authenticated OPERATOR users. Must run after verifyToken. */
export const verifyOperator = requireRole(ROLES.OPERATOR);

export default verifyOperator;
