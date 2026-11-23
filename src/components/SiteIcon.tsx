import React, { useState } from "react";

const HOST = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/** The site's own icon (its /favicon.ico), loaded by the browser from that site; nothing when it has none */
export const SiteIcon: React.FC<{ host?: string | null }> = ({ host }) => {
  const [failed, setFailed] = useState(false);
  const name = (host ?? "").trim().toLowerCase().replace(/^www\./, "");
  if (failed || !HOST.test(name)) return null;
  return (
    <img
      src={`https://${name}/favicon.ico`}
      alt=""
      aria-hidden="true"
      width={14}
      height={14}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="inline-block w-3.5 h-3.5 shrink-0 rounded-xs align-[-2px]"
    />
  );
};
