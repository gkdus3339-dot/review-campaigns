/* On-device text recognition for campaign screenshots. */
(function () {
  "use strict";

  const library = "https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/6.0.1";
  const corePath = "https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0";
  let enginePromise;

  function loadEngine() {
    if (!enginePromise) {
      enginePromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const fail = () => {
          clearTimeout(timer);
          script.remove();
          reject(new Error("사진 인식 도구를 불러오지 못했어요."));
        };
        const timer = setTimeout(fail, 20000);
        script.src = `${library}/tesseract.min.js`;
        script.crossOrigin = "anonymous";
        script.integrity = "sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED";
        script.onload = () => {
          if (!window.Tesseract?.createWorker) return fail();
          clearTimeout(timer);
          resolve(window.Tesseract);
        };
        script.onerror = fail;
        document.head.append(script);
      }).catch((error) => {
        enginePromise = null;
        throw error;
      });
    }
    return enginePromise;
  }

  function untilAbort(task, signal) {
    return new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
      task.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    });
  }

  async function rasterize(url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error("비어 있는 사진이에요.");

    const scale = Math.min(1, 1600 / Math.min(width, height), 7500 / Math.max(width, height), Math.sqrt(6000000 / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function read(photos, onProgress, cancel) {
    const signal = AbortSignal.any([cancel, AbortSignal.timeout(60000)]);
    let worker;
    try {
      const engine = await untilAbort(loadEngine(), signal);
      const started = engine.createWorker(["kor", "eng"], 1, {
        corePath,
        workerPath: `${library}/worker.min.js`,
      }).then(async (ready) => {
        if (signal.aborted) {
          await ready.terminate();
          throw signal.reason;
        }
        worker = ready;
      });
      await untilAbort(started, signal);
      await untilAbort(worker.setParameters({ tessedit_pageseg_mode: engine.PSM.AUTO }), signal);

      const texts = [];
      let unreadable = 0;
      for (const [index, photo] of photos.entries()) {
        const imageSignal = AbortSignal.any([cancel, AbortSignal.timeout(45000)]);
        onProgress(index + 1);
        let canvas;
        try {
          canvas = await untilAbort(rasterize(photo.url), imageSignal);
          const { data } = await untilAbort(worker.recognize(canvas), imageSignal);
          const text = data.text.trim();
          if (/[\p{L}\p{N}]/u.test(text)) texts.push(text);
          else unreadable += 1;
        } catch (error) {
          if (cancel.aborted) throw error;
          if (imageSignal.aborted) {
            unreadable += photos.length - index;
            break;
          }
          unreadable += 1;
        } finally {
          if (canvas) canvas.width = canvas.height = 0;
        }
      }
      return { text: texts.join("\n\n"), unreadable };
    } finally {
      if (worker) await worker.terminate();
    }
  }

  window.ReviewNotesImageReader = { read };
})();
