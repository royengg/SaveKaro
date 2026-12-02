const templateUrl = process.env.WEB_DOCUMENT_TEMPLATE_URL || "http://frontend/_application.html";

export async function readWebTemplate(file?: string) {
  const response = await fetch(file ? new URL(file, templateUrl) : templateUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(2_500),
  });
  if (!response.ok) throw new Error(`Frontend document template returned HTTP ${response.status}`);
  return response.text();
}
