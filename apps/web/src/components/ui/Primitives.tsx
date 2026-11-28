'use client';

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { clsx } from 'clsx';

export function Card({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay }}
      className={clsx(
        'rounded-2xl border border-[#E5E0D5] dark:border-[#1F322D] bg-white dark:bg-[#121E1B] shadow-sm',
        className
      )}
    >
      {children}
    </motion.div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toUpperCase();
  const styles =
    s === 'ACTIVE' || s === 'APPROVED' || s === 'SETTLED' || s === 'PAID' || s === 'SUCCEEDED' || s === 'VERIFIED'
      ? 'bg-emerald-900/10 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 border-emerald-700/20'
      : s === 'REJECTED' || s === 'FAILED' || s === 'EXPIRED'
        ? 'bg-red-900/10 text-red-800 dark:bg-red-500/15 dark:text-red-300 border-red-700/20'
        : s === 'INFO_REQUESTED' || s === 'APPEALED' || s === 'PENDING_UNDERWRITING' || s === 'UNDER_REVIEW'
          ? 'bg-amber-700/10 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300 border-amber-700/20'
          : 'bg-stone-200/70 text-stone-800 dark:bg-stone-700/40 dark:text-stone-200 border-stone-400/30';

  return (
    <span className={clsx('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border', styles)}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function AnimatedCounter({ value, prefix = '', decimals = 0 }: { value: number; prefix?: string; decimals?: number }) {
  const [display, setDisplay] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      setDisplay(value);
      return;
    }
    let start = 0;
    const steps = 20;
    const inc = value / steps;
    const timer = setInterval(() => {
      start += inc;
      if (start >= value) {
        setDisplay(value);
        clearInterval(timer);
      } else {
        setDisplay(start);
      }
    }, 18);
    return () => clearInterval(timer);
  }, [value, reduceMotion]);

  return (
    <span>
      {prefix}
      {display.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </span>
  );
}

export function Button({
  children,
  variant = 'primary',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
}) {
  const variants = {
    primary:
      'bg-[#064E3B] hover:bg-[#047857] text-[#FAF8F5] shadow-sm disabled:opacity-50',
    secondary:
      'bg-[#C6A15B] hover:bg-[#b08d4b] text-[#111827] font-semibold shadow-sm disabled:opacity-50',
    outline:
      'border border-[#D5CFC2] dark:border-[#2B433D] bg-transparent hover:bg-[#F3EFE6] dark:hover:bg-[#1A2B26] text-current disabled:opacity-50',
    danger:
      'bg-red-700 hover:bg-red-800 text-white shadow-sm disabled:opacity-50',
  };

  return (
    <button
      {...props}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed',
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
}
