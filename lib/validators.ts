import { z } from "zod";
export const loginSchema = z.object({ email: z.string().trim().email().max(120), password: z.string().min(6).max(128) });
export const scanSchema = z.object({
  shipmentId: z.string().min(1), barcode: z.string().trim().min(1).max(128),
  expectedBarcode: z.string().min(1).max(128).optional(),
  poNo: z.string().max(1024).optional(),
});
