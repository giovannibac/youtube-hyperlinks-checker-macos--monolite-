import { useMemo, useState, useEffect, useRef } from "react";
import { motion } from "motion/react";
import { CrawlJobState } from "../types";

interface PancakeLaneProps {
  job: CrawlJobState | null;
  lang?: "en" | "it";
}

export default function PancakeLane({ job, lang = "en" }: PancakeLaneProps) {
  const [isReturning, setIsReturning] = useState(false);
  const [returnProgressPercent, setReturnProgressPercent] = useState<number | null>(null);

  const isRunning = job ? job.status === "running" : false;

  // Calculate scan progress
  const activeProgress = useMemo(() => {
    if (!job) return 0;
    const pagesScanned = job.pagesScanned || 0;
    const pagesDiscovered = job.pagesDiscovered || 0;
    if (pagesDiscovered > 2) {
      return Math.min(100, Math.round((pagesScanned / pagesDiscovered) * 100));
    }
    // If completed and not running anymore, we can default to 100% progress
    if (job.status === "completed") {
      return 100;
    }
    return 0;
  }, [job]);

  // Track previous values for transitions
  const prevIsRunning = useRef(isRunning);
  const prevJobExist = useRef(job !== null);
  const prevProgress = useRef(activeProgress);

  // Keep progress and running states updated continuously
  useEffect(() => {
    if (isRunning) {
      prevProgress.current = activeProgress;
    }
  }, [activeProgress, isRunning]);

  useEffect(() => {
    const wasRunning = prevIsRunning.current;
    const existed = prevJobExist.current;

    const stoppedRunning = wasRunning && !isRunning;
    const resetCleared = existed && !job && prevProgress.current > 0;

    if (stoppedRunning || resetCleared) {
      const startProgress = prevProgress.current;
      setIsReturning(true);
      setReturnProgressPercent(startProgress);

      const frame = requestAnimationFrame(() => {
        setReturnProgressPercent(0);
      });

      const timeout = setTimeout(() => {
        setIsReturning(false);
        setReturnProgressPercent(null);
      }, 2200);

      return () => {
        cancelAnimationFrame(frame);
        clearTimeout(timeout);
        setIsReturning(false);
        setReturnProgressPercent(null);
      };
    }

    prevIsRunning.current = isRunning;
    prevJobExist.current = job !== null;
  }, [isRunning, job]);

  const pancakeProgress = (isReturning && returnProgressPercent !== null)
    ? returnProgressPercent
    : isRunning
      ? activeProgress
      : 0;

  // Handle position left string
  const leftStyle = useMemo(() => {
    if (!isRunning && !isReturning) {
      return "5%"; // Left-aligned when idle
    }
    return `calc(${pancakeProgress}% * 0.90 + 5%)`;
  }, [isRunning, isReturning, pancakeProgress]);

  return (
    <div 
      className="w-full flex items-center relative h-12 overflow-visible select-none"
      id="pancake-lane-container"
    >
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes pancake-gentle-bounce {
          0%, 100% {
            transform: translateY(4px);
          }
          50% {
            transform: translateY(-6px);
          }
        }
        .animate-pancake-gentle {
          animation: pancake-gentle-bounce 1.2s infinite ease-in-out;
        }
      `}} />

      {/* Hardware-accelerated smooth floating pancake with spring transition of its position */}
      <motion.div 
        className={`absolute top-1/2 w-8 h-8 flex items-center justify-center`}
        style={{ 
          left: leftStyle,
          y: "-50%",
          x: "-50%"
        }}
        animate={{ 
          left: leftStyle,
          opacity: 1
        }}
        transition={{
          type: "spring",
          stiffness: isReturning ? 45 : 85,
          damping: isReturning ? 15 : 18,
          mass: 0.9
        }}
      >
        {/* Soft floor shadow */}
        <div 
          className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-4.5 h-[3px] bg-amber-950/8 rounded-full blur-[2px] pointer-events-none transition-opacity duration-300"
          style={{
            opacity: 0.45,
          }}
        />
        <div 
          className={`relative text-[24px] leading-none flex items-center justify-center w-full h-full ${
            (isRunning || isReturning) ? "animate-pancake-gentle" : ""
          }`}
          title={
            !(isRunning || isReturning) 
              ? (lang === "it" ? "Pancake pronto per il tracciamento" : "Pancake ready for tracking")
              : (lang === "it" ? "Pancake attivo nel viaggio temporale" : "Pancake tracking travel active")
          }
        >
          <span>🥞</span>
        </div>
      </motion.div>
    </div>
  );
}
