import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface SecretStatus {
  available: boolean;
  source: "env" | "keychain" | "unknown";
  reference: string;
  detail?: string;
}

export interface SecretResolver {
  resolve(secretRef: string): Promise<string>;
  check(secretRef: string): Promise<SecretStatus>;
}

function parseKeychainRef(rest: string): { service: string; account?: string } {
  const slashIndex = rest.indexOf("/");
  if (slashIndex === -1) {
    return { service: rest };
  }
  const service = rest.slice(0, slashIndex);
  const account = rest.slice(slashIndex + 1);
  return account.length > 0 ? { service, account } : { service };
}

export async function readMacKeychainSecret(service: string, account?: string): Promise<string> {
  if (process.platform !== "darwin") {
    throw new Error("macOS Keychain secrets are only supported on darwin.");
  }
  const args = ["find-generic-password", "-s", service];
  if (account) {
    args.push("-a", account);
  }
  args.push("-w");

  try {
    const { stdout } = await execFileAsync("/usr/bin/security", args, { timeout: 5000 });
    const value = stdout.trim();
    if (!value) {
      throw new Error(`Keychain item "${service}" is empty.`);
    }
    return value;
  } catch (err) {
    throw new Error(
      `Failed to read macOS Keychain secret (${service}${account ? `/${account}` : ""}): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

export async function setMacKeychainSecret(
  service: string,
  account: string,
  secretValue: string
): Promise<void> {
  if (process.platform !== "darwin") {
    throw new Error("macOS Keychain secrets are only supported on darwin.");
  }
  await execFileAsync(
    "/usr/bin/security",
    ["add-generic-password", "-U", "-s", service, "-a", account, "-w", secretValue],
    { timeout: 5000 }
  );
}

export class DefaultSecretResolver implements SecretResolver {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  async resolve(secretRef: string): Promise<string> {
    if (secretRef.startsWith("env:")) {
      const varName = secretRef.slice(4).trim();
      const value = this.env[varName];
      if (!value || value.trim().length === 0) {
        throw new Error(`Environment variable "${varName}" is not set or empty.`);
      }
      return value.trim();
    }

    if (secretRef.startsWith("keychain:")) {
      const rest = secretRef.slice(9).trim();
      const { service, account } = parseKeychainRef(rest);
      if (!service) {
        throw new Error(`Invalid keychain reference "${secretRef}".`);
      }
      return readMacKeychainSecret(service, account);
    }

    throw new Error(
      `Unsupported secret_ref "${secretRef}". Use "env:VAR_NAME" or "keychain:loa/<name>". Plaintext keys in config are disallowed.`
    );
  }

  async check(secretRef: string): Promise<SecretStatus> {
    if (secretRef.startsWith("env:")) {
      const varName = secretRef.slice(4).trim();
      const value = this.env[varName];
      const available = Boolean(value && value.trim().length > 0);
      return {
        available,
        source: "env",
        reference: secretRef,
        detail: available ? `env ${varName} is set` : `env ${varName} is missing`,
      };
    }

    if (secretRef.startsWith("keychain:")) {
      try {
        await this.resolve(secretRef);
        return {
          available: true,
          source: "keychain",
          reference: secretRef,
          detail: "keychain item readable",
        };
      } catch (err) {
        return {
          available: false,
          source: "keychain",
          reference: secretRef,
          detail: err instanceof Error ? err.message : String(err),
        };
      }
    }

    return {
      available: false,
      source: "unknown",
      reference: secretRef,
      detail: 'Unsupported secret_ref format (use "env:..." or "keychain:...")',
    };
  }
}
