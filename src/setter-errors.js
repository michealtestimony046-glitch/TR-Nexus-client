export function setterErrorText(result, route = "") {
  const status = Number(result?.response?.status) || 0;
  const body = result?.data || {};
  const code = String(body.code || (status ? `HTTP_${status}` : "NETWORK_ERROR"));
  const reason = status === 401 && route.includes("/admin/")
    ? "admin login required"
    : String(body.error || (status ? "request failed" : "network request failed"));
  return `Error ${status}: ${reason} (${code})`;
}

export function setterNetworkError(error, route = "") {
  const reason = String(error?.message || "network request failed").replace(/[\r\n]+/g, " ").slice(0, 160);
  return setterErrorText({ data: { error: `${route ? `${route}: ` : ""}${reason}`, code: "NETWORK_ERROR" } });
}
