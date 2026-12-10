interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
  readonly EW_STANDALONE?: 'true' | 'false';
  readonly EARLY_WARNING_MOCK_URL?: string;
  readonly EARLY_WARNING_MOCK_POINTS?: string;
  readonly AUTH_AUTHORITY?: string;
  readonly API_GATEWAY_URL?: string;
  readonly SHELL_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.css';
declare module '*.webp' {
  const url: string;
  export default url;
}
declare module '*.png' {
  const url: string;
  export default url;
}
declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
