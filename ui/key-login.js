// Older WebAuthn implementations do not yet have the JSON conversion methods.
const decode = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (x) =>
    x.charCodeAt(0),
  );
const encode = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export async function ceremony(options, create) {
  const pk = window.PublicKeyCredential;
  if (!pk || !navigator.credentials) throw Error("unsupported");
  const convert = create
    ? "parseCreationOptionsFromJSON"
    : "parseRequestOptionsFromJSON";
  let publicKey;
  if (pk[convert]) publicKey = pk[convert](options);
  else {
    publicKey = { ...options, challenge: decode(options.challenge) };
    if (create)
      publicKey.user = { ...options.user, id: decode(options.user.id) };
    for (const k of ["excludeCredentials", "allowCredentials"])
      if (options[k])
        publicKey[k] = options[k].map((x) => ({ ...x, id: decode(x.id) }));
  }
  const c = await navigator.credentials[create ? "create" : "get"]({
    publicKey,
  });
  if (!c) throw Error("cancelled");
  if (c.toJSON) return c.toJSON();
  const r = c.response;
  return {
    id: c.id,
    rawId: encode(c.rawId),
    type: c.type,
    clientExtensionResults: c.getClientExtensionResults(),
    authenticatorAttachment: c.authenticatorAttachment,
    response: {
      clientDataJSON: encode(r.clientDataJSON),
      ...(create
        ? {
            attestationObject: encode(r.attestationObject),
            transports: r.getTransports?.() || [],
          }
        : {
            authenticatorData: encode(r.authenticatorData),
            signature: encode(r.signature),
            userHandle: r.userHandle ? encode(r.userHandle) : undefined,
          }),
    },
  };
}
