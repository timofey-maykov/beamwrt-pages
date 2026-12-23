// WebKit before 17.4. Preserve both cancellation and the timeout reason.
if (!AbortSignal.any) {
  AbortSignal.any = function (signals) {
    const sources = [...new Set(signals)];
    const controller = new AbortController();
    const stop = ({target}) => {
      for (const signal of sources) signal.removeEventListener("abort", stop);
      controller.abort(target.reason);
    };
    for (const signal of sources) {
      if (signal.aborted) { stop({target:signal}); break; }
      signal.addEventListener("abort", stop, {once:true});
    }
    return controller.signal;
  };
}
