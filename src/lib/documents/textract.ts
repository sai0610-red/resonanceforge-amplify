import "server-only";
import { DetectDocumentTextCommand, TextractClient } from "@aws-sdk/client-textract";

let client: TextractClient | undefined;

/** Calls synchronous DetectDocumentText with the Amplify runtime role's credentials. */
export async function detectDocumentText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  client ??= new TextractClient({ region: process.env.TEXTRACT_REGION || process.env.AWS_REGION || "us-east-1" });
  const res = await client.send(new DetectDocumentTextCommand({ Document: { Bytes: bytes } }));
  const lines = (res.Blocks ?? []).filter((b) => b.BlockType === "LINE" && b.Text).map((b) => b.Text as string);
  return { text: lines.join("\n"), pages: res.DocumentMetadata?.Pages ?? 1 };
}
