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

  function dailyviewContent(canvas, lines) {
    const { width, height } = canvas;
    // The site name and menu bound the mobile WebView, leaving the field rows in between.
    const site = lines.find(({ text, bbox }) =>
      /daily\s*view\s*\.?\s*kr|데일리뷰\s*[|｜]?\s*블로그\s*체험단/iu.test(text) && bbox.y0 < height * .19);
    const menu = lines.find(({ text, bbox }) => /전체\s*메뉴|마이\s*페이지|받은\s*메[시세]지/u.test(text) && bbox.y0 > height * .92);
    if (!site || !menu) return null;
    const title = lines.find(({ text, bbox }) => /캠페인\s*이용\s*안내/u.test(text) && bbox.y0 < height * .25);
    const top = Math.round(title ? title.bbox.y1 + height * .021 : height * .227);
    const bottom = Math.round(menu.bbox.y0 - height * .053);
    if (bottom - top < height * .45) return null;

    const left = Math.round(width * .028);
    const body = document.createElement("canvas");
    body.width = Math.round(width * .974) - left;
    body.height = bottom - top;
    const context = body.getContext("2d", { alpha: false, willReadFrequently: true });
    context.drawImage(canvas, left, top, body.width, body.height, 0, 0, body.width, body.height);
    const pixels = context.getImageData(0, 0, body.width, body.height);
    const rowSize = body.width * 4;
    for (let row = 0; row < pixels.data.length; row += rowSize) {
      let dark = 0;
      for (let channel = row; channel < row + rowSize; channel += 4) {
        const shade = Math.round((pixels.data[channel] * .299 + pixels.data[channel + 1] * .587 + pixels.data[channel + 2] * .114 - 30) * 255 / 195);
        pixels.data[channel] = pixels.data[channel + 1] = pixels.data[channel + 2] = shade;
        if (shade < 240) dark++;
      }
      if (dark > body.width * .76) pixels.data.fill(255, row, row + rowSize);
    }
    context.putImageData(pixels, 0, 0);
    return body;
  }

  async function recognize(worker, engine, canvas, signal) {
    await untilAbort(worker.setParameters({ tessedit_pageseg_mode: engine.PSM.AUTO }), signal);
    const portrait = canvas.height > canvas.width * 1.5;
    const { data } = await untilAbort(worker.recognize(canvas, {}, { blocks: portrait, text: true }), signal);
    const text = data.text.trim();
    if (!portrait || !/dailyview|데일리뷰/iu.test(text)) return { text };
    const lines = (data.blocks ?? []).flatMap(({ paragraphs }) => paragraphs.flatMap(({ lines }) => lines));
    const body = dailyviewContent(canvas, lines);
    if (!body) return { text };
    try {
      await untilAbort(worker.setParameters({ tessedit_pageseg_mode: engine.PSM.SINGLE_BLOCK }), signal);
      const result = await untilAbort(worker.recognize(body), signal);
      const bodyText = result.data.text.trim();
      if (/[가-힣]{2}/u.test(bodyText)) {
        return { text: "데일리뷰\n" + bodyText, alternate: text };
      }
    } catch {
      // Keep the full screenshot reading if the additional layout pass fails.
    } finally {
      body.width = body.height = 0;
    }
    return { text };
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
      const screenshots = [];
      let unreadable = 0;
      for (const [index, photo] of photos.entries()) {
        const imageSignal = AbortSignal.any([cancel, AbortSignal.timeout(45000)]);
        onProgress(index + 1);
        let canvas;
        try {
          canvas = await untilAbort(rasterize(photo.url), imageSignal);
          const result = await recognize(worker, engine, canvas, imageSignal);
          if (cancel.aborted) throw cancel.reason;
          if (/[\p{L}\p{N}]/u.test(result.text)) screenshots.push(result);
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
      return { screenshots, unreadable };
    } finally {
      if (worker) await worker.terminate();
    }
  }

  window.ReviewNotesImageReader = { read };
})();
