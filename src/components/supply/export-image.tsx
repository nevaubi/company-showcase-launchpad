// "Image": saves or copies a picture of one region of the supply-chain page (the map as it is drawn now, or the list of
// what stands out), with a title and a source line drawn in. The picture is made in the browser from what is on screen;
// nothing is sent anywhere and the page does not move.
import { useState } from "react";
import { Copy, Download, ImageDown } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { downloadFile } from "@/lib/exports/chart-export";
import { imageName, nodeToPng, type CanvasLayer, type ImageFrame } from "@/lib/export/node-image";
import { cn } from "@/lib/utils";

export interface ExportImageProps {
  /** the element to draw, read when the reader asks for the picture */
  target: () => HTMLElement | null;
  /** title, subtitle and source line as they stand now */
  frame: () => ImageFrame;
  /** canvases the page draws itself (the globe), as copies that can be saved */
  layers?: () => CanvasLayer[];
  /** words for the file name ("NVDA", "supply chain", "globe") */
  name: string[];
  /** what the picture is of, for the control's name ("the map") */
  of: string;
  compact?: boolean;
  className?: string;
}

const canCopy = () => typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

export function ExportImage({ target, frame, name, of, layers, compact, className }: ExportImageProps) {
  const [busy, setBusy] = useState(false);
  const make = () => {
    const node = target();
    if (!node) return Promise.reject(new Error("Nothing to draw"));
    return nodeToPng(node, frame(), layers?.() ?? []);
  };
  const save = async () => {
    setBusy(true);
    try {
      downloadFile(await make(), imageName(name, new Date().toISOString().slice(0, 10)));
      toast.success("Image saved", { description: "A PNG of what is on screen, with its source line." });
    } catch (e) {
      console.error("Image export failed", e);
      toast.error("The image could not be made", { description: "Try again, or use the browser's own screenshot." });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    setBusy(true);
    try {
      /* the picture is handed over as a promise, so the browser still counts the click as the reason for the copy */
      await navigator.clipboard.write([new ClipboardItem({ "image/png": make() })]);
      toast.success("Image copied", { description: "Paste it into a document or a message." });
    } catch {
      toast.error("The image could not be copied", { description: "Save it as a file instead." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={busy} aria-label={`Export an image of ${of}`} title={`Save or copy a picture of ${of}`} data-export-skip=""
          className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border bg-card px-2.5 text-xs font-medium shadow-paper transition-colors duration-150 hover:border-foreground/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 motion-reduce:transition-none", compact && "h-7 px-2 text-[11px] font-normal text-muted-foreground shadow-none hover:text-foreground", className)}>
          <ImageDown className="size-3.5" aria-hidden="true" />{busy ? "Preparing" : "Image"}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={() => void save()}><Download className="size-3.5" aria-hidden="true" />Download PNG</DropdownMenuItem>
        {canCopy() && <DropdownMenuItem onSelect={() => void copy()}><Copy className="size-3.5" aria-hidden="true" />Copy image</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
