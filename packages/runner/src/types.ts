import type { PermissionMode, WireProtocol } from "@loa-ai/core";

export interface ToolDetectionResult {
  id: string;
  installed: boolean;
  binaryPath?: string;
  version?: string;
  supportedProtocols: WireProtocol[];
  error?: string;
}

export interface ToolInvocationSpec {
  runId: string;
  cwd: string;
  prompt: string;
  modelId: string;
  contextWindow?: number;
  permissionMode: PermissionMode;
  gatewayBaseUrl: string;
  ephemeralToken: string;
  protocol: WireProtocol;
  tempDir: string;
  extraFiles?: string[];
}

export interface PreparedCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
  unsetEnv?: string[];
  tempConfigPath: string;
}

export interface ParsedAgentOutput {
  summary: string;
  structuredEvents: number;
}

export interface ToolAdapter {
  readonly id: string;
  supportedProtocols(): WireProtocol[];
  detect(configuredBinary?: string): Promise<ToolDetectionResult>;
  prepareCommand(spec: ToolInvocationSpec, binaryPath: string): Promise<PreparedCommand>;
  parseOutput(stdout: string, stderr: string): ParsedAgentOutput;
}
