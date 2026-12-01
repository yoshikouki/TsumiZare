"use client";

import { ImageDown, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { appUrl } from "@/config/site";
import { scoreboard } from "./result-scoreboard";

const generateResultImage = async ({
  score,
  filledCellsNumber,
}: {
  score: number;
  filledCellsNumber: number;
}) => {
  const fontData = await fetch("/fonts/Inter-Black.ttf").then((res) =>
    res.arrayBuffer()
  );

  const { default: satori } = await import("satori");
  const svgString = await satori(scoreboard({ score, filledCellsNumber }), {
    width: 320,
    height: 320,
    debug: false,
    fonts: [
      {
        name: "Roboto",
        data: fontData,
        weight: 900,
        style: "normal",
      },
    ],
  });
  const canvas = await svgStringToCanvas({
    svgString,
    width: 1200,
    height: 1200,
  });
  const pngBlob = await canvasToBlob(canvas);

  return pngBlob;
};

const svgStringToCanvas = ({
  svgString,
  width,
  height,
}: {
  svgString: string;
  width: number;
  height: number;
}): Promise<HTMLCanvasElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Failed to get 2d context"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas);
    };
    img.onerror = (e) => reject(e);
    img.src = `data:image/svg+xml;base64,${btoa(svgString)}`;
  });

const canvasToBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });

const imageFileName = () => `TsumiZare-result-${new Date().toISOString()}.png`;

function saveImage(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export const ResultViewer = ({
  score,
  filledCellsNumber,
}: {
  score: number;
  filledCellsNumber: number;
}) => {
  const shareResultImage = async () => {
    const blob = await generateResultImage({ score, filledCellsNumber });
    if (!blob) {
      console.error("Failed to convert canvas to blob");
      return;
    }

    const file = new File([blob], imageFileName(), { type: "image/png" });
    if (
      typeof navigator.share !== "function" ||
      !navigator.canShare?.({ files: [file] })
    ) {
      saveImage(blob, file.name);
      return;
    }

    try {
      await navigator.share({
        files: [file],
        title: `TsumiZare Result: ${score} points`,
        text: `あー楽しかった！ #TsumiZare \n ${appUrl}`,
      });
    } catch (error) {
      console.error("Failed to share:", error);
    }
  };

  const downloadResultImage = async () => {
    const blob = await generateResultImage({ score, filledCellsNumber });
    if (!blob) {
      console.error("Failed to convert canvas to blob");
      return;
    }

    saveImage(blob, imageFileName());
  };

  return (
    <>
      <div className="aspect-square w-full">
        {scoreboard({ score, filledCellsNumber })}
      </div>

      <div className="flex w-full gap-2">
        <Button
          aria-label="結果を共有"
          onClick={shareResultImage}
          variant={"outline"}
          size="icon"
        >
          <Share />
        </Button>
        <Button
          aria-label="結果画像を保存"
          onClick={downloadResultImage}
          variant={"outline"}
          size="icon"
        >
          <ImageDown />
        </Button>
      </div>
    </>
  );
};
