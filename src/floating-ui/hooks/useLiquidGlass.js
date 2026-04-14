import { useEffect, useMemo, useState } from "preact/hooks";

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundedRectSdf(px, py, width, height, radius) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const qx = Math.abs(px - halfWidth) - (halfWidth - radius);
  const qy = Math.abs(py - halfHeight) - (halfHeight - radius);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - radius;
}

function buildDisplacementMap({
  width,
  height,
  radius,
  bezelWidth,
  profileBias,
  glassThickness,
}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) {
    return { dataUrl: "", maxDisplacement: 0 };
  }

  const image = context.createImageData(width, height);
  const { data } = image;
  const effectiveRadius = clamp(radius, 0, Math.min(width, height) / 2);
  const effectiveBezel = Math.max(6, Math.min(bezelWidth, Math.min(width, height) / 2));
  const sampleStep = 1.25;
  let maxMagnitude = 0;
  const vectors = new Float32Array(width * height * 2);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const distance = roundedRectSdf(x + 0.5, y + 0.5, width, height, effectiveRadius);
      const radialDistance = clamp(-distance, 0, effectiveBezel);
      const t = radialDistance / effectiveBezel;
      const rimWeight = Math.pow(1 - t, 1.65 + profileBias * 1.1);
      const liftWeight = Math.pow(Math.sin(t * Math.PI), 1.35);
      const magnitude = (rimWeight * 0.72 + liftWeight * 0.18) * glassThickness;

      if (magnitude <= 0.0005) {
        continue;
      }

      const gradX = roundedRectSdf(x + 0.5 + sampleStep, y + 0.5, width, height, effectiveRadius)
        - roundedRectSdf(x + 0.5 - sampleStep, y + 0.5, width, height, effectiveRadius);
      const gradY = roundedRectSdf(x + 0.5, y + 0.5 + sampleStep, width, height, effectiveRadius)
        - roundedRectSdf(x + 0.5, y + 0.5 - sampleStep, width, height, effectiveRadius);
      const gradLength = Math.hypot(gradX, gradY) || 1;
      const vectorX = (-gradX / gradLength) * magnitude;
      const vectorY = (-gradY / gradLength) * magnitude;
      const vectorIndex = (y * width + x) * 2;
      vectors[vectorIndex] = vectorX;
      vectors[vectorIndex + 1] = vectorY;
      maxMagnitude = Math.max(maxMagnitude, Math.abs(vectorX), Math.abs(vectorY));
    }
  }

  const scale = maxMagnitude || 1;
  for (let i = 0; i < width * height; i += 1) {
    const vectorIndex = i * 2;
    const dataIndex = i * 4;
    data[dataIndex] = clamp(Math.round(128 + (vectors[vectorIndex] / scale) * 127), 0, 255);
    data[dataIndex + 1] = clamp(Math.round(128 + (vectors[vectorIndex + 1] / scale) * 127), 0, 255);
    data[dataIndex + 2] = 128;
    data[dataIndex + 3] = 255;
  }

  context.putImageData(image, 0, 0);

  return {
    dataUrl: canvas.toDataURL(),
    maxDisplacement: Math.max(1, scale * effectiveBezel * 0.85),
  };
}

function useElementSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") {
      return undefined;
    }

    const measure = () => {
      const rect = node.getBoundingClientRect();
      setSize({
        width: Math.max(0, Math.round(rect.width)),
        height: Math.max(0, Math.round(rect.height)),
      });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

export function useLiquidGlass(ref, options) {
  const { width, height } = useElementSize(ref);
  const filterId = useMemo(() => `floating-liquid-${Math.random().toString(36).slice(2, 10)}`, []);

  const map = useMemo(() => {
    if (typeof document === "undefined" || width < 16 || height < 16) {
      return null;
    }

    return buildDisplacementMap({
      width,
      height,
      radius: options.radius,
      bezelWidth: options.bezelWidth,
      profileBias: options.profileBias,
      glassThickness: options.glassThickness,
    });
  }, [height, options.bezelWidth, options.glassThickness, options.profileBias, options.radius, width]);

  const svgProps = useMemo(() => {
    if (!map) {
      return null;
    }

    return {
      filterId,
      width,
      height,
      href: map.dataUrl,
      scale: map.maxDisplacement * clamp(options.scaleRatio, 0, 2),
    };
  }, [filterId, height, map, options.scaleRatio, width]);

  const backdropFilter = svgProps
    ? `url(#${svgProps.filterId})`
    : "none";

  return {
    svgProps,
    backdropStyle: {
      backdropFilter,
      WebkitBackdropFilter: backdropFilter,
    },
    surfaceStyle: {},
  };
}
