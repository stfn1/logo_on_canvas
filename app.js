const CANVAS_WIDTH = 1200;
const CANVAS_HEIGHT = 630;
const LOGO_SAFE_WIDTH = 0.58;
const LOGO_SAFE_HEIGHT = 0.23;
const COLOR_MATCH_DISTANCE = 42;
const VECTOR_RENDER_SCALE = 6;

const state = {
  image: null,
  sourceName: "logo-canvas",
  analysis: null,
};

const elements = {
  canvas: document.querySelector("#previewCanvas"),
  dropZone: document.querySelector("#dropZone"),
  dropHint: document.querySelector("#dropHint"),
  fileInput: document.querySelector("#fileInput"),
  downloadButton: document.querySelector("#downloadButton"),
};

const context = elements.canvas.getContext("2d");
elements.canvas.width = CANVAS_WIDTH;
elements.canvas.height = CANVAS_HEIGHT;

function colorDistance(a, b) {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

function luminance(color) {
  return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
}

function pixelAt(data, width, x, y) {
  const index = (y * width + x) * 4;
  return {
    r: data[index],
    g: data[index + 1],
    b: data[index + 2],
    a: data[index + 3],
  };
}

function averageColors(colors) {
  const total = colors.reduce(
    (sum, color) => ({
      r: sum.r + color.r,
      g: sum.g + color.g,
      b: sum.b + color.b,
      a: sum.a + color.a,
    }),
    { r: 0, g: 0, b: 0, a: 0 },
  );

  return {
    r: total.r / colors.length,
    g: total.g / colors.length,
    b: total.b / colors.length,
    a: total.a / colors.length,
  };
}

function estimateBackground(data, width, height) {
  const gridSamples = [];
  const samples = [];
  const step = Math.max(1, Math.floor(Math.min(width, height) / 80));

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      gridSamples.push(pixelAt(data, width, x, y));
    }
  }

  const transparentGridSamples = gridSamples.filter((sample) => sample.a < 10);

  if (transparentGridSamples.length / gridSamples.length > 0.1) {
    return null;
  }

  for (let x = 0; x < width; x += step) {
    samples.push(pixelAt(data, width, x, 0));
    samples.push(pixelAt(data, width, x, height - 1));
  }

  for (let y = 0; y < height; y += step) {
    samples.push(pixelAt(data, width, 0, y));
    samples.push(pixelAt(data, width, width - 1, y));
  }

  const transparentSamples = samples.filter((sample) => sample.a < 10);

  if (transparentSamples.length / samples.length > 0.1) {
    return null;
  }

  const opaqueSamples = samples.filter((sample) => sample.a > 245);

  if (!opaqueSamples.length) {
    return null;
  }

  const whiteSamples = opaqueSamples.filter(
    (sample) => sample.r > 245 && sample.g > 245 && sample.b > 245,
  );
  const blackSamples = opaqueSamples.filter(
    (sample) => sample.r < 10 && sample.g < 10 && sample.b < 10,
  );

  if (whiteSamples.length / opaqueSamples.length > 0.35) {
    return { r: 255, g: 255, b: 255, a: 255 };
  }

  if (blackSamples.length / opaqueSamples.length > 0.35) {
    return { r: 0, g: 0, b: 0, a: 255 };
  }

  const background = averageColors(opaqueSamples);
  const matchingSamples = opaqueSamples.filter((sample) => colorDistance(sample, background) < 24);

  return matchingSamples.length / opaqueSamples.length > 0.7 ? background : null;
}

function getAnalysisSize(image, isVector) {
  if (!isVector) {
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
    };
  }

  const ratio = image.naturalWidth / image.naturalHeight || CANVAS_WIDTH / CANVAS_HEIGHT;
  const targetWidth = Math.max(image.naturalWidth, CANVAS_WIDTH * VECTOR_RENDER_SCALE);
  const targetHeight = targetWidth / ratio;

  return {
    width: Math.round(targetWidth),
    height: Math.round(targetHeight),
  };
}

function analyzeImage(image, isVector) {
  const scratch = document.createElement("canvas");
  const scratchContext = scratch.getContext("2d", { willReadFrequently: true });
  const analysisSize = getAnalysisSize(image, isVector);
  scratch.width = analysisSize.width;
  scratch.height = analysisSize.height;
  scratchContext.imageSmoothingEnabled = true;
  scratchContext.imageSmoothingQuality = "high";
  scratchContext.drawImage(image, 0, 0, scratch.width, scratch.height);

  const imageData = scratchContext.getImageData(0, 0, scratch.width, scratch.height);
  const { data, width, height } = imageData;
  const background = estimateBackground(data, width, height);
  const shouldRemoveBackground = Boolean(background);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let logoR = 0;
  let logoG = 0;
  let logoB = 0;
  let logoCount = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const color = {
        r: data[index],
        g: data[index + 1],
        b: data[index + 2],
        a: data[index + 3],
      };
      const transparent = color.a < 10;
      const sameAsBackground =
        shouldRemoveBackground && colorDistance(color, background) < COLOR_MATCH_DISTANCE;

      if (transparent || sameAsBackground) {
        data[index + 3] = 0;
        continue;
      }

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      logoR += color.r;
      logoG += color.g;
      logoB += color.b;
      logoCount += 1;
    }
  }

  const bounds =
    maxX >= minX && maxY >= minY
      ? { sx: minX, sy: minY, sw: maxX - minX + 1, sh: maxY - minY + 1 }
      : { sx: 0, sy: 0, sw: width, sh: height };
  const logoColor = logoCount
    ? { r: logoR / logoCount, g: logoG / logoCount, b: logoB / logoCount }
    : { r: 0, g: 0, b: 0 };
  const backgroundIsDark = background && luminance(background) < 0.18;
  const backgroundIsLight = background && luminance(background) > 0.86;
  const needsBackgroundRemoval = Boolean(background && !backgroundIsDark && !backgroundIsLight);
  const hasTransparentBackground = !background;
  const logoIsVeryLight = luminance(logoColor) > 0.78;
  const canvasColor = backgroundIsDark || (hasTransparentBackground && logoIsVeryLight)
    ? "#000000"
    : "#ffffff";

  scratchContext.putImageData(imageData, 0, 0);

  return {
    background,
    bounds,
    canvasColor,
    isVector,
    needsBackgroundRemoval,
    processedCanvas: scratch,
  };
}

function getLogoFit(source) {
  return {
    maxWidth: CANVAS_WIDTH * LOGO_SAFE_WIDTH,
    maxHeight: CANVAS_HEIGHT * LOGO_SAFE_HEIGHT,
  };
}

function draw() {
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = state.analysis?.canvasColor || "#ffffff";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  if (!state.image || !state.analysis) return;

  const source = state.analysis.bounds;
  const { maxWidth, maxHeight } = getLogoFit(source);
  const imageRatio = source.sw / source.sh;
  const boxRatio = maxWidth / maxHeight;
  const drawWidth = imageRatio > boxRatio ? maxWidth : maxHeight * imageRatio;
  const drawHeight = imageRatio > boxRatio ? maxWidth / imageRatio : maxHeight;
  const x = (CANVAS_WIDTH - drawWidth) / 2;
  const y = (CANVAS_HEIGHT - drawHeight) / 2;
  const shouldDrawOriginal = !state.analysis.needsBackgroundRemoval;
  const drawSource = shouldDrawOriginal ? state.image : state.analysis.processedCanvas;
  const sourceScaleX = shouldDrawOriginal
    ? state.image.naturalWidth / state.analysis.processedCanvas.width
    : 1;
  const sourceScaleY = shouldDrawOriginal
    ? state.image.naturalHeight / state.analysis.processedCanvas.height
    : 1;

  context.drawImage(
    drawSource,
    source.sx * sourceScaleX,
    source.sy * sourceScaleY,
    source.sw * sourceScaleX,
    source.sh * sourceScaleY,
    x,
    y,
    drawWidth,
    drawHeight,
  );
}

function safeFilename(name) {
  return name
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function loadFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const isVector = file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    const image = new Image();
    image.addEventListener("load", () => {
      state.image = image;
      state.analysis = analyzeImage(image, isVector);
      state.sourceName = safeFilename(file.name) || "logo-canvas";
      elements.downloadButton.disabled = false;
      elements.dropHint.textContent = file.name;
      elements.dropHint.classList.add("is-loaded");
      draw();
    });
    image.addEventListener("error", () => {
      elements.dropHint.textContent = "That image could not be loaded";
      elements.dropHint.classList.remove("is-loaded");
    });
    image.src = reader.result;
  });
  reader.readAsDataURL(file);
}

function downloadPng() {
  draw();

  const link = document.createElement("a");
  link.download = `${state.sourceName}-canvas.png`;
  link.href = elements.canvas.toDataURL("image/png");
  link.click();
}

elements.fileInput.addEventListener("change", (event) => {
  loadFile(event.target.files[0]);
});

elements.dropZone.addEventListener("dragenter", (event) => {
  event.preventDefault();
  elements.dropZone.classList.add("is-dragging");
});

elements.dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
});

elements.dropZone.addEventListener("dragleave", () => {
  elements.dropZone.classList.remove("is-dragging");
});

elements.dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  elements.dropZone.classList.remove("is-dragging");
  loadFile(event.dataTransfer.files[0]);
});

elements.downloadButton.addEventListener("click", downloadPng);

draw();
