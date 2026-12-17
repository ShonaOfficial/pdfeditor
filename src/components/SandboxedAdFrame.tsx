import React, { useMemo } from 'react';

interface SandboxedAdFrameProps {
  html: string;
  title: string;
  className?: string;
  heightClassName?: string;
  darkBg?: boolean;
}

/**
 * Renders admin-configured third-party HTML/embed ad snippets inside an isolated
 * cross-origin sandboxed iframe (no allow-same-origin, no allow-top-navigation)
 * so clickable sponsor links and ad-network scripts work without accessing the
 * host app's DOM, cookies, or session tokens.
 */
export const SandboxedAdFrame: React.FC<SandboxedAdFrameProps> = ({
  html,
  title,
  className = '',
  heightClassName = 'h-[60px]',
  darkBg = false,
}) => {
  const srcDoc = useMemo(() => {
    const bg = darkBg ? '#020617' : 'transparent';
    const fg = darkBg ? '#f8fafc' : '#0f172a';
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: ${bg};
        color: ${fg};
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      img, video, iframe {
        max-width: 100%;
        max-height: 100%;
        border: 0;
      }
      a {
        color: inherit;
        cursor: pointer;
      }
    </style>
  </head>
  <body>${html}</body>
</html>`;
  }, [html, darkBg]);

  return (
    <iframe
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"
      referrerPolicy="no-referrer"
      loading="lazy"
      className={`w-full border-0 block ${heightClassName} ${className}`}
    />
  );
};
