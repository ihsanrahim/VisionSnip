/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Camera, 
  Type, 
  Pencil, 
  Highlighter, 
  Square, 
  Circle, 
  Trash2, 
  Download, 
  Copy, 
  Scissors,
  ChevronRight,
  Settings,
  X,
  Check,
  Palette,
  ClipboardList,
  Loader2,
  Undo2,
  Eraser
} from 'lucide-react';
import { Stage, Layer, Image as KonvaImage, Line, Rect, Ellipse, Text } from 'react-konva';
import { motion, AnimatePresence } from 'motion/react';
import { performOCR } from './services/ocrService';
import confetti from 'canvas-confetti';

type Tool = 'pencil' | 'highlighter' | 'rect' | 'circle' | 'text' | 'eraser';
type Annotation = {
  id: string;
  tool: Tool;
  color: string;
  points?: number[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  opacity?: number;
};

export default function App() {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [activeTool, setActiveTool] = useState<Tool>('pencil');
  const [color, setColor] = useState('#ff4444');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<string | null>(null);
  const [isProcessingOcr, setIsProcessingOcr] = useState(false);
  const [clipboard, setClipboard] = useState<string[]>([]);
  const [showClipboard, setShowClipboard] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionRect, setSelectionRect] = useState<{ x: number, y: number, width: number, height: number } | null>(null);
  const [fullImage, setFullImage] = useState<HTMLImageElement | null>(null);
  
  const stageRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  const cropImage = useCallback(() => {
    if (!fullImage || !selectionRect) return;

    const canvas = document.createElement('canvas');
    const scaleX = fullImage.naturalWidth / stageSize.width;
    const scaleY = fullImage.naturalHeight / stageSize.height;

    // Normalize rect (handle negative width/height)
    const x = selectionRect.width > 0 ? selectionRect.x : selectionRect.x + selectionRect.width;
    const y = selectionRect.height > 0 ? selectionRect.y : selectionRect.y + selectionRect.height;
    const width = Math.abs(selectionRect.width);
    const height = Math.abs(selectionRect.height);

    canvas.width = width * scaleX;
    canvas.height = height * scaleY;
    
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(
      fullImage,
      x * scaleX, y * scaleY, width * scaleX, height * scaleY,
      0, 0, canvas.width, canvas.height
    );

    const croppedImg = new Image();
    croppedImg.src = canvas.toDataURL('image/png');
    croppedImg.onload = () => {
      setImage(croppedImg);
      setIsSelecting(false);
      setSelectionRect(null);
      setFullImage(null);
    };
  }, [fullImage, selectionRect, stageSize]);

  const handleMouseUp = useCallback(() => {
    if (isSelecting && selectionRect && Math.abs(selectionRect.width) > 10 && Math.abs(selectionRect.height) > 10) {
      cropImage();
    } else if (isSelecting) {
      setSelectionRect(null);
    }
    setSelectedId(null);
  }, [isSelecting, selectionRect, cropImage]);

  // Handle window resizing
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        // Subtract padding (p-8 = 64px total)
        setStageSize({
          width: containerRef.current.offsetWidth - 64,
          height: containerRef.current.offsetHeight - 64,
        });
      }
    };
    
    const observer = new ResizeObserver(updateSize);
    if (containerRef.current) observer.observe(containerRef.current);
    
    updateSize();

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    });

    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      observer.disconnect();
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseUp]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstallable(false);
    }
    setDeferredPrompt(null);
  };

  const captureScreen = async () => {
    try {
      setErrorMessage(null);
      setIsCapturing(true);
      
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        throw new Error("Your browser does not support screen capture. Please try using a modern browser like Chrome or Edge.");
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { 
          displaySurface: 'monitor',
          cursor: 'always' 
        } as any,
      });
      
      const video = document.createElement('video');
      video.srcObject = stream;
      video.play();

      video.onloadedmetadata = () => {
        setTimeout(() => {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(video, 0, 0);
          
          const img = new Image();
          img.src = canvas.toDataURL('image/png');
          img.onload = () => {
            setFullImage(img);
            setIsSelecting(true);
            setIsCapturing(false);
            stream.getTracks().forEach(track => track.stop());
          };
        }, 500);
      };
    } catch (err: any) {
      console.error("Error capturing screen:", err);
      setIsCapturing(false);
      
      if (err.name === 'NotAllowedError' || err.message?.includes('Permission denied')) {
        setErrorMessage("Screen capture permission was denied. Please click 'New Snip' again and ensure you select a screen/window and click 'Share'.");
      } else {
        setErrorMessage(err.message || "An unexpected error occurred while capturing the screen.");
      }
    }
  };

  const handleMouseDown = useCallback((e: any) => {
    const pos = e.target.getStage().getPointerPosition();
    
    if (isSelecting) {
      setSelectionRect({ x: pos.x, y: pos.y, width: 0, height: 0 });
      return;
    }

    if (!image) return;
    const newAnnotation: Annotation = {
      id: Math.random().toString(36).substr(2, 9),
      tool: activeTool,
      color: color,
      opacity: activeTool === 'highlighter' ? 0.4 : 1,
      points: [pos.x, pos.y],
      x: pos.x,
      y: pos.y,
      width: 0,
      height: 0,
    };
    setAnnotations([...annotations, newAnnotation]);
    setSelectedId(newAnnotation.id);
  }, [isSelecting, image, activeTool, color, annotations]);

  const handleMouseMove = useCallback((e: any) => {
    const stage = e.target.getStage();
    const pos = stage.getPointerPosition();

    if (isSelecting && selectionRect) {
      setSelectionRect({
        ...selectionRect,
        width: pos.x - selectionRect.x,
        height: pos.y - selectionRect.y,
      });
      return;
    }

    if (!selectedId || !image) return;
    
    setAnnotations(prev => prev.map(ann => {
      if (ann.id === selectedId) {
        if (ann.tool === 'pencil' || ann.tool === 'highlighter') {
          return { ...ann, points: [...(ann.points || []), pos.x, pos.y] };
        } else if (ann.tool === 'rect' || ann.tool === 'circle') {
          return {
            ...ann,
            width: pos.x - (ann.x || 0),
            height: pos.y - (ann.y || 0),
          };
        }
      }
      return ann;
    }));
  }, [isSelecting, selectionRect, selectedId, image]);

  const clearCanvas = () => {
    setAnnotations([]);
    setImage(null);
    setFullImage(null);
    setIsSelecting(false);
    setSelectionRect(null);
    setOcrResult(null);
  };

  const downloadImage = () => {
    if (!stageRef.current) return;
    const uri = stageRef.current.toDataURL();
    const link = document.createElement('a');
    link.download = `snip-${Date.now()}.png`;
    link.href = uri;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 }
    });
  };

  const handleOCR = async () => {
    if (!stageRef.current) return;
    setIsProcessingOcr(true);
    try {
      const dataUrl = stageRef.current.toDataURL();
      const text = await performOCR(dataUrl);
      setOcrResult(text);
      if (text && text !== 'No text detected') {
        setClipboard(prev => [text, ...prev].slice(0, 10));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsProcessingOcr(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    // Could add a toast here
  };

  return (
    <div className="min-h-screen bg-[#0f0f12] text-white font-sans selection:bg-emerald-500/30">
      {/* Header / Toolbar */}
      <header className="fixed top-0 left-0 right-0 h-16 bg-black/40 backdrop-blur-xl border-b border-white/10 flex items-center justify-between px-6 z-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <Scissors className="w-5 h-5 text-black" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight">VisionSnip</h1>
        </div>

        <div className="flex items-center gap-2 bg-white/5 p-1 rounded-xl border border-white/5">
          <ToolButton 
            active={activeTool === 'pencil'} 
            onClick={() => setActiveTool('pencil')} 
            icon={<Pencil className="w-4 h-4" />} 
            label="Pencil"
          />
          <ToolButton 
            active={activeTool === 'highlighter'} 
            onClick={() => setActiveTool('highlighter')} 
            icon={<Highlighter className="w-4 h-4" />} 
            label="Highlight"
          />
          <ToolButton 
            active={activeTool === 'rect'} 
            onClick={() => setActiveTool('rect')} 
            icon={<Square className="w-4 h-4" />} 
            label="Rectangle"
          />
          <ToolButton 
            active={activeTool === 'circle'} 
            onClick={() => setActiveTool('circle')} 
            icon={<Circle className="w-4 h-4" />} 
            label="Circle"
          />
          <ToolButton 
            active={activeTool === 'eraser'} 
            onClick={() => setActiveTool('eraser')} 
            icon={<Eraser className="w-4 h-4" />} 
            label="Eraser"
          />
          <div className="w-px h-4 bg-white/10 mx-1" />
          <div className="flex items-center gap-1 px-2">
            {['#ff4444', '#44ff44', '#4444ff', '#ffff44', '#ffffff'].map(c => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-5 h-5 rounded-full border-2 transition-transform hover:scale-110 ${color === c ? 'border-white scale-110' : 'border-transparent'}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button 
            onClick={() => setShowClipboard(!showClipboard)}
            className="p-2 hover:bg-white/10 rounded-lg transition-colors relative"
          >
            <ClipboardList className="w-5 h-5 text-white/70" />
            {clipboard.length > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-emerald-500 rounded-full" />
            )}
          </button>
          
          {isInstallable && (
            <button 
              onClick={handleInstall}
              className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-lg text-sm font-medium transition-all border border-white/10"
            >
              <Download className="w-4 h-4" />
              Install App
            </button>
          )}

          <button 
            onClick={captureScreen}
            disabled={isCapturing}
            className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black px-4 py-2 rounded-lg font-medium transition-all disabled:opacity-50"
          >
            {isCapturing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            New Snip
          </button>
        </div>
      </header>

      {/* Main Canvas Area */}
      <main className="pt-16 h-screen flex flex-col relative overflow-hidden">
        <div ref={containerRef} className="flex-1 relative bg-[radial-gradient(#ffffff08_1px,transparent_1px)] [background-size:24px_24px]">
          {errorMessage && (
            <motion.div 
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-red-500/10 border border-red-500/50 text-red-200 px-4 py-3 rounded-xl flex items-center gap-3 backdrop-blur-md max-w-md shadow-2xl"
            >
              <div className="w-8 h-8 bg-red-500/20 rounded-full flex items-center justify-center shrink-0">
                <X className="w-4 h-4 text-red-400" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">{errorMessage}</p>
              </div>
              <button onClick={() => setErrorMessage(null)} className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}

          {!image && !fullImage ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/30">
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-center"
              >
                <div className="w-20 h-20 bg-white/5 rounded-3xl flex items-center justify-center mx-auto mb-6 border border-white/10">
                  <Scissors className="w-10 h-10" />
                </div>
                <h2 className="text-xl font-medium text-white/60 mb-2">Ready to capture</h2>
                <p className="text-sm max-w-xs mx-auto">Click "New Snip" to capture your screen and start annotating.</p>
              </motion.div>
            </div>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center p-8">
              <div className="relative bg-black shadow-2xl rounded-lg overflow-hidden border border-white/10 max-w-full max-h-full">
                {isSelecting && fullImage && (
                  <div className="absolute inset-0 z-50 pointer-events-none flex items-center justify-center">
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-4 pointer-events-auto">
                      <div className="bg-emerald-500 text-black px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider shadow-lg">
                        Drag to select area
                      </div>
                      <button 
                        onClick={() => {
                          setIsSelecting(false);
                          setFullImage(null);
                          setSelectionRect(null);
                        }}
                        className="bg-red-500 text-white px-4 py-1 rounded-full text-xs font-bold uppercase tracking-wider shadow-lg hover:bg-red-400 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                <Stage
                  width={isSelecting ? stageSize.width : (image?.width || 0)}
                  height={isSelecting ? stageSize.height : (image?.height || 0)}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  ref={stageRef}
                  style={{ cursor: isSelecting ? 'crosshair' : 'default' }}
                >
                  {isSelecting && fullImage && (
                    <>
                      <Layer>
                        <KonvaImage 
                          image={fullImage} 
                          width={stageSize.width} 
                          height={stageSize.height} 
                        />
                      </Layer>
                      <Layer>
                        {/* Dark overlay */}
                        <Rect
                          x={0}
                          y={0}
                          width={stageSize.width}
                          height={stageSize.height}
                          fill="black"
                          opacity={0.6}
                        />
                        {selectionRect && (
                          <Rect
                            x={selectionRect.x}
                            y={selectionRect.y}
                            width={selectionRect.width}
                            height={selectionRect.height}
                            fill="white"
                            globalCompositeOperation="destination-out"
                          />
                        )}
                        {selectionRect && (
                          <Rect
                            x={selectionRect.x}
                            y={selectionRect.y}
                            width={selectionRect.width}
                            height={selectionRect.height}
                            stroke="#10b981"
                            strokeWidth={2}
                            dash={[5, 5]}
                          />
                        )}
                      </Layer>
                    </>
                  )}
                  
                  {image && !isSelecting && (
                    <Layer>
                      <KonvaImage image={image} />
                      {annotations.map((ann) => {
                        if (ann.tool === 'pencil' || ann.tool === 'highlighter' || ann.tool === 'eraser') {
                          return (
                            <Line
                              key={ann.id}
                              points={ann.points}
                              stroke={ann.color}
                              strokeWidth={ann.tool === 'highlighter' ? 20 : 5}
                              tension={0.5}
                              lineCap="round"
                              lineJoin="round"
                              opacity={ann.opacity}
                              globalCompositeOperation={ann.tool === 'eraser' ? 'destination-out' : 'source-over'}
                            />
                          );
                        } else if (ann.tool === 'rect') {
                          return (
                            <Rect
                              key={ann.id}
                              x={ann.x}
                              y={ann.y}
                              width={ann.width}
                              height={ann.height}
                              stroke={ann.color}
                              strokeWidth={3}
                            />
                          );
                        } else if (ann.tool === 'circle') {
                          return (
                            <Ellipse
                              key={ann.id}
                              x={(ann.x || 0) + (ann.width || 0) / 2}
                              y={(ann.y || 0) + (ann.height || 0) / 2}
                              radiusX={Math.abs((ann.width || 0) / 2)}
                              radiusY={Math.abs((ann.height || 0) / 2)}
                              stroke={ann.color}
                              strokeWidth={3}
                            />
                          );
                        }
                        return null;
                      })}
                    </Layer>
                  )}
                </Stage>

                {/* Floating Actions for Active Image */}
                <div className="absolute bottom-4 right-4 flex items-center gap-2 bg-black/80 backdrop-blur-md p-2 rounded-xl border border-white/10 shadow-2xl">
                  <ActionButton onClick={handleOCR} loading={isProcessingOcr} icon={<Type className="w-4 h-4" />} label="OCR" />
                  <div className="w-px h-4 bg-white/10 mx-1" />
                  <ActionButton onClick={downloadImage} icon={<Download className="w-4 h-4" />} label="Save" />
                  <ActionButton onClick={clearCanvas} icon={<Trash2 className="w-4 h-4" />} label="Discard" variant="danger" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* OCR Result Panel */}
        <AnimatePresence>
          {ocrResult && (
            <motion.div 
              initial={{ x: 400 }}
              animate={{ x: 0 }}
              exit={{ x: 400 }}
              className="absolute top-20 right-6 w-80 bg-[#1a1a1e] border border-white/10 rounded-2xl shadow-2xl z-40 overflow-hidden"
            >
              <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/5">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Type className="w-4 h-4 text-emerald-500" />
                  Extracted Text
                </h3>
                <button onClick={() => setOcrResult(null)} className="p-1 hover:bg-white/10 rounded">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4">
                <div className="bg-black/40 rounded-lg p-3 text-sm text-white/80 font-mono max-h-60 overflow-y-auto leading-relaxed border border-white/5">
                  {ocrResult}
                </div>
                <button 
                  onClick={() => {
                    copyToClipboard(ocrResult);
                    confetti({ particleCount: 30, spread: 50, origin: { x: 0.8, y: 0.2 } });
                  }}
                  className="w-full mt-4 flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  <Copy className="w-4 h-4" />
                  Copy to Clipboard
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Clipboard History */}
        <AnimatePresence>
          {showClipboard && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="absolute top-20 right-6 w-80 bg-[#1a1a1e] border border-white/10 rounded-2xl shadow-2xl z-40 overflow-hidden"
            >
              <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/5">
                <h3 className="text-sm font-semibold flex items-center gap-2 text-emerald-500">
                  <ClipboardList className="w-4 h-4" />
                  Clipboard History
                </h3>
                <button onClick={() => setShowClipboard(false)} className="p-1 hover:bg-white/10 rounded">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-2 max-h-[400px] overflow-y-auto">
                {clipboard.length === 0 ? (
                  <div className="p-8 text-center text-white/30 text-sm">
                    No history yet
                  </div>
                ) : (
                  clipboard.map((item, idx) => (
                    <div key={idx} className="group p-3 hover:bg-white/5 rounded-xl transition-colors border border-transparent hover:border-white/5 mb-2">
                      <p className="text-xs text-white/60 line-clamp-3 mb-2 font-mono">{item}</p>
                      <button 
                        onClick={() => copyToClipboard(item)}
                        className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        Copy
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Status */}
      <footer className="fixed bottom-0 left-0 right-0 h-8 bg-black/60 backdrop-blur-md border-t border-white/5 flex items-center justify-between px-4 text-[10px] uppercase tracking-widest text-white/40 font-bold">
        <div className="flex items-center gap-4">
          <span>VisionSnip v1.0</span>
          <span className="flex items-center gap-1">
            <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
            Ready
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span>{image ? `${image.width}x${image.height}` : 'No Capture'}</span>
          <span>{annotations.length} Annotations</span>
        </div>
      </footer>
    </div>
  );
}

function ToolButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`p-2 rounded-lg transition-all flex items-center gap-2 ${active ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20' : 'text-white/60 hover:bg-white/5 hover:text-white'}`}
    >
      {icon}
    </button>
  );
}

function ActionButton({ onClick, icon, label, variant = 'default', loading = false }: { onClick: () => void, icon: React.ReactNode, label: string, variant?: 'default' | 'danger', loading?: boolean }) {
  const baseClass = "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all";
  const variants = {
    default: "bg-white/10 hover:bg-white/20 text-white",
    danger: "hover:bg-red-500/20 text-red-400 hover:text-red-300"
  };

  return (
    <button onClick={onClick} disabled={loading} className={`${baseClass} ${variants[variant]}`}>
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : icon}
      {label}
    </button>
  );
}
