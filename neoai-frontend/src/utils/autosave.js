/**
 * Saves the latest value once changes pause for `delayMs`. One request runs at a time, so a slow
 * older request can never overwrite a newer value. A value that could not be saved is kept for retry.
 * onStatus: "saving", "saved" with { result }, or "error" with { error }.
 */
export function createAutosave({ save, onStatus, delayMs = 1000 }) {
  let pending = null; // { value } not sent yet; null is itself a valid value
  let isDue = false; // the pause is over, so pending may be sent
  let hasFailed = false; // pending was refused and waits for retry or a newer value
  let isRunning = false;
  let timerId;
  let waiters = [];

  function send() {
    if (isRunning || !pending || !isDue) {
      return;
    }
    const current = pending;
    pending = null;
    isDue = false;
    hasFailed = false;
    isRunning = true;
    save(current.value).then(
      (result) => finish(() => !pending && onStatus("saved", { result })),
      (error) =>
        finish(() => {
          if (!pending) {
            pending = current;
            hasFailed = true;
            onStatus("error", { error });
          }
        })
    );
  }

  function finish(report) {
    isRunning = false;
    report();
    send();
    if (!isRunning && (!pending || hasFailed)) {
      waiters.forEach((resolve) => resolve());
      waiters = [];
    }
  }

  function sendNow() {
    clearTimeout(timerId);
    if (pending) {
      isDue = true;
      onStatus("saving", {});
      send();
    }
  }

  return {
    schedule(value) {
      pending = { value };
      isDue = false;
      hasFailed = false;
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        isDue = true;
        send();
      }, delayMs);
      onStatus("saving", {});
    },
    /** Resolves when nothing is left to send, or when the last value could not be saved. */
    flush() {
      sendNow();
      return isRunning ? new Promise((resolve) => waiters.push(resolve)) : Promise.resolve();
    },
    retry: sendNow,
    hasUnsaved: () => isRunning || pending !== null
  };
}
