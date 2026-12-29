'use client';

import React, { useEffect, useRef } from 'react';
import { calm } from '../kit';
import styles from './fibs.module.scss';

/**
 * The lie detector's paper: a line that scrolls by and shakes more the more nervous the
 * room is. `nerves` runs from 0 (calm) to 1 (caught red-handed). Change `jolt` to any new
 * value to make the needle jump once, for a keystroke or a stamp.
 */
export default function Polygraph({ nerves = 0.15, jolt = 0, className = '' }: { nerves?: number; jolt?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ nerves, kick: 0 });
  useEffect(() => {
    live.current.nerves = nerves;
  }, [nerves]);

  useEffect(() => {
    if (jolt) live.current.kick = 1;
  }, [jolt]);

  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d')!;
    const still = calm();
    const STEP = 3; // CSS pixels between points on the line
    let points: number[] = [];
    let width = 0;
    let height = 0;
    let ratio = 1;
    let frame = 0;
    let last = performance.now();
    let carry = 0;
    let phase = Math.random() * 100;
    let level = live.current.nerves;

    const size = () => {
      const box = element.getBoundingClientRect();
      ratio = Math.min(2, window.devicePixelRatio || 1);
      width = box.width;
      height = box.height;
      element.width = Math.max(1, width * ratio);
      element.height = Math.max(1, height * ratio);
      const wanted = Math.ceil(width / STEP) + 2;
      while (points.length < wanted) points.unshift(0);
      points = points.slice(-wanted);
    };

    // One new reading: a slow sway, a faster tremble, and now and then a heartbeat.
    const reading = () => {
      phase += 0.21;
      level += (live.current.nerves - level) * 0.04;
      const kick = live.current.kick;
      live.current.kick *= 0.86;
      const sway = Math.sin(phase * 0.6) * 0.1;
      const tremble = (Math.sin(phase * 2.3) + Math.sin(phase * 3.7 + 1)) * 0.2 * level;
      const beat = phase % 9 < 0.6 ? Math.sin((phase % 9) * 5.2) * (0.25 + level * 0.5) : 0;
      const noise = (Math.random() - 0.5) * (0.06 + level * 0.5 + kick * 0.9);
      return Math.max(-1, Math.min(1, sway + tremble + beat + noise + (Math.random() < 0.5 ? kick : -kick) * 0.8));
    };

    const draw = () => {
      const style = getComputedStyle(element);
      const ink = style.getPropertyValue(level > 0.6 ? '--hot' : '--fibs').trim() || '#fff';
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const middle = height / 2;
      const reach = height * 0.44;
      context.lineWidth = Math.max(1.5, height * 0.035);
      context.lineJoin = 'round';
      context.lineCap = 'round';
      context.strokeStyle = ink;
      context.beginPath();
      points.forEach((value, i) => {
        const x = width - (points.length - 1 - i) * STEP;
        if (i) context.lineTo(x, middle + value * reach);
        else context.moveTo(x, middle + value * reach);
      });
      context.stroke();
      // The needle's tip.
      const tip = middle + (points[points.length - 1] || 0) * reach;
      context.fillStyle = ink;
      context.beginPath();
      context.arc(width - 1 - context.lineWidth, tip, context.lineWidth * 1.6, 0, Math.PI * 2);
      context.fill();
    };

    const tick = (now: number) => {
      carry += Math.min(100, now - last);
      last = now;
      while (carry >= 16) {
        carry -= 16;
        points.push(reading());
        points.shift();
      }
      draw();
      frame = requestAnimationFrame(tick);
    };

    size();
    if (still) {
      points = points.map((_, i) => Math.sin(i * 0.25) * 0.18);
      draw();
    } else {
      for (let i = 0; i < points.length; i++) points[i] = reading();
      frame = requestAnimationFrame(tick);
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => (size(), still && draw()));
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, []);

  return <canvas ref={canvas} className={`${styles.polygraph} ${className}`} aria-hidden="true" />;
}
