import { asyncHandler } from "../../utils/asyncHandler.js";
import { created, ok } from "../../utils/ApiResponse.js";
import * as requestService from "./service.js";

export const createRequest = asyncHandler(async (req, res) => {
  const request = await requestService.createRequest(req.user, req.body);
  return created(res, "Collection request created successfully", { request });
});

export const getMyRequests = asyncHandler(async (req, res) => {
  const data = await requestService.listRequests(req.user, req.validatedQuery ?? {});
  return ok(res, "Collection requests fetched successfully", data);
});

export const getAssignedRequests = asyncHandler(async (req, res) => {
  const data = await requestService.listRequests(req.user, req.validatedQuery ?? {});
  return ok(res, "Assigned collection requests fetched successfully", data);
});

export const getAllRequests = asyncHandler(async (req, res) => {
  const data = await requestService.listRequests(req.user, req.validatedQuery ?? {});
  return ok(res, "Collection requests fetched successfully", data);
});

export const getRequest = asyncHandler(async (req, res) => {
  const request = await requestService.getRequestDetail(req.user, req.params.id);
  return ok(res, "Collection request fetched successfully", { request });
});

export const cancelRequest = asyncHandler(async (req, res) => {
  const request = await requestService.cancelRequest(req.user, req.params.id);
  return ok(res, "Collection request cancelled successfully", { request });
});

export const approveRequest = asyncHandler(async (req, res) => {
  const request = await requestService.approveRequest(req.user, req.params.id, req.body);
  return ok(res, "Collection request approved and operator assigned", { request });
});

export const rejectRequest = asyncHandler(async (req, res) => {
  const request = await requestService.rejectRequest(req.user, req.params.id, req.body);
  return ok(res, "Collection request rejected", { request });
});

export const assignOperator = asyncHandler(async (req, res) => {
  const request = await requestService.assignOperator(req.user, req.params.id, req.body);
  return ok(res, "Operator assigned successfully", { request });
});

export const scheduleRequest = asyncHandler(async (req, res) => {
  const request = await requestService.scheduleRequest(req.user, req.params.id, req.body);
  return ok(res, "Pickup scheduled successfully", { request });
});

export const collectRequest = asyncHandler(async (req, res) => {
  const request = await requestService.collectRequest(req.user, req.params.id, req.body);
  return ok(res, "Waste collection recorded successfully", { request });
});

export const confirmFinalFee = asyncHandler(async (req, res) => {
  const request = await requestService.confirmFinalFee(req.user, req.params.id);
  return ok(res, "Final fee confirmed and payment requested", { request });
});

export const completeRequest = asyncHandler(async (req, res) => {
  const request = await requestService.completeRequest(req.user, req.params.id);
  return ok(res, "Collection request completed successfully", { request });
});
