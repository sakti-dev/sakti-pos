import { Elysia } from "elysia";
import { protectedRegisterRoutes } from "./protected-routes";

export const registersRoutes = new Elysia().use(protectedRegisterRoutes);
