import { asyncHandler } from "../../utils/asyncHandler.js";
import { created, ok } from "../../utils/ApiResponse.js";
import * as operatorService from "./service.js";

export const getOperators = asyncHandler(async (req, res) => {
  const data = await operatorService.listOperators(req.validatedQuery ?? {});
  return ok(res, "Operators fetched successfully", data);
});

export const getActiveOperators = asyncHandler(async (req, res) => {
  const operators = await operatorService.listActiveOperators();
  return ok(res, "Active operators fetched successfully", { operators });
});

export const getOperator = asyncHandler(async (req, res) => {
  const data = await operatorService.getOperatorById(req.params.id);
  return ok(res, "Operator fetched successfully", data);
});

export const createOperator = asyncHandler(async (req, res) => {
  const operator = await operatorService.createOperator(req.body);
  return created(res, "Operator account created successfully", { operator });
});

export const updateOperator = asyncHandler(async (req, res) => {
  const operator = await operatorService.updateOperator(req.params.id, req.body);
  return ok(res, "Operator updated successfully", { operator });
});

export const deleteOperator = asyncHandler(async (req, res) => {
  const data = await operatorService.deleteOperator(req.params.id);
  return ok(res, "Operator deleted successfully", data);
});
