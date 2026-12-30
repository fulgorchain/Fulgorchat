export async function prepareAlerts() {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
  } catch {
    /* preview without a secure worker */
  }
}

export async function allowAlerts() {
  if (!("Notification" in window)) return "unsupported" as const;
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm === "granted") await prepareAlerts();
  return perm;
}

export async function showAlert(title: string, body: string, tag: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const text = body.slice(0, 140);
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, {
        body: text,
        icon: "/__grok/icon-180.png",
        badge: "/__grok/icon-180.png",
        tag,
      });
      return;
    }
  } catch {
    /* fall through to the page notification */
  }
  try {
    new Notification(title, { body: text, icon: "/__grok/icon-180.png", tag });
  } catch {
    /* the phone refused the banner */
  }
}

export async function setHomeBadge(count: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (value?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0) await nav.setAppBadge?.(count);
    else await nav.clearAppBadge?.();
  } catch {
    /* badge is only available on the installed icon */
  }
}
