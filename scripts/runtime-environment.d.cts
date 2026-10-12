export type RuntimeEnvironment = Readonly<{
  repositoryRoot: string;
  nodeEnv: "development" | "test" | "production";
  webPort: number;
  apiPort: number;
  webUrl: string;
  apiUrl: string;
  trustProxyHops: number;
  enabledPlugins: readonly string[];
}>;
export const repositoryRoot: string;
export function resolveRuntimeEnvironment(environment?: NodeJS.ProcessEnv): RuntimeEnvironment;
export function readRepositoryEnvironment(environment?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
export function loadRuntimeEnvironment(environment?: NodeJS.ProcessEnv): RuntimeEnvironment;
