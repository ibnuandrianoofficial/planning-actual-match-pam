import { createHash } from "node:crypto";

export const PO_WORKSPACE_ID = "warehouse-po-checking";

const fileWorkspacePrefix = "po-file-";

export function fileWorkspaceId(filename: string) {
  return fileWorkspacePrefix + createHash("sha256").update(filename, "utf8").digest("hex");
}

export function isFileWorkspace(id: string) {
  return id.startsWith(fileWorkspacePrefix);
}
