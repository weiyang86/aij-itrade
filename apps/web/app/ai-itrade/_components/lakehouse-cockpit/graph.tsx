"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ShellIcon } from "../shell/Icon";
import type { ShellIconName } from "../shell/Icon";
import { curveBetween, graphSelection, layers, relations, ruleById, tableById, tables, topicLabels } from "./catalog";
import type { GraphMode, RuleId, Topic } from "./catalog";
import { createMotionController } from "./motion";
import s from "./cockpit.module.css";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");
const glyph = (name: string): ShellIconName => name === "shield" ? "trade" : name === "leads" ? "marketing" : name === "file" ? "trade" : name as ShellIconName;

function Hologram({ level, icon }: { level: number; icon: string }) {
  const shapes = [
    <g key="ods"><ellipse cx="60" cy="27" rx="33" ry="13" /><path d="M27 27v23a33 13 0 0 0 66 0V27M27 38a33 13 0 0 0 66 0M27 50a33 13 0 0 0 66 0" /></g>,
    <path key="dwd" d="M60 13 94 29 60 46 26 29zM26 29v15l34 18 34-18V29M60 46v16M26 44v9l34 18 34-18v-9" />,
    <g key="dws"><path d="m60 9 31 17v34L60 76 29 60V26zm0 0v34l31 17m-62 0 31-17 31-17M60 76V43L29 26" /><path className={s.lakeGemDetail} d="m60 17 24 13v26L60 68 36 56V30z" /></g>,
    <path key="ads" d="M33 18h54a6 6 0 0 1 6 6v31a6 6 0 0 1-6 6H33a6 6 0 0 1-6-6V24a6 6 0 0 1 6-6zm-6 13h66M52 62v8m16-8v8m-25 0h34" />,
  ];
  return <span className={s.lakeHologram} data-anchor="true" aria-hidden="true"><svg viewBox="0 0 120 104" focusable="false">
    <path className={s.lakePlinthShadow} d="M60 60 112 82 60 104 8 82z" />
    <path className={s.lakePlinth} d="M60 53 110 75 60 97 10 75zM10 75v5l50 22 50-22v-5" />
    <path className={s.lakePlinthInlay} d="M60 61 92 75 60 90 28 75z" /><g className={s.lakeGem}>{shapes[level]}</g>
  </svg><span className={s.lakeGemIcon}><ShellIcon name={glyph(icon)} /></span></span>;
}

export type LakehouseGraphProps = {
  caseId: RuleId; selected: string; mode: GraphMode; topic: Topic; focus: string; hasRisk: boolean;
  onMode: (mode: GraphMode) => void; onTopic: (topic: Topic) => void; onSelect: (id: string) => void;
};

/** React owns nodes and SVG. ResizeObserver derives all paths from the rendered anchors. */
export function LakehouseGraph(props: LakehouseGraphProps) {
  const t = useBusinessText(messages);
  const { mode, caseId, selected, topic, focus, hasRisk } = props;
  const diagram = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const svgPhase = useRef(0);
  const [geometry, setGeometry] = useState({ width: 1, height: 1, paths: {} as Record<number, string> });
  const [motion, setMotion] = useState({ paused: true, phase: 0, playing: false });
  const controller = useMemo(() => createMotionController(setMotion), []);
  const markerId = useId().replace(/:/g, "");
  const rule = ruleById.get(caseId)!;
  const impact = mode === "impact", selection = graphSelection(mode, caseId, topic, focus);
  const colors = hasRisk && impact ? ["#ffcf8d", "#ff977c", "#e69afa"] : ["#57ead7", "#6ebfff", "#b59cff"];

  useEffect(() => { controller.stop(); }, [controller, mode, caseId]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => { controller.stop(); };
    const hide = () => { if (document.hidden) controller.stop(); };
    media.addEventListener("change", change); document.addEventListener("visibilitychange", hide);
    if (!media.matches && !document.hidden) controller.replay();
    return () => { media.removeEventListener("change", change); document.removeEventListener("visibilitychange", hide); controller.stop(); };
  }, [controller]);
  useEffect(() => {
    const node = diagram.current;
    if (!node) return;
    const measure = () => {
      const bounds = node.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const paths: Record<number, string> = {};
      for (const edge of relations) {
        const from = nodes.current.get(edge.from), to = nodes.current.get(edge.to);
        if (!from || !to) continue;
        const a = (from.querySelector("[data-anchor]") || from).getBoundingClientRect();
        const b = (to.querySelector("[data-anchor]") || to).getBoundingClientRect();
        paths[edge.id] = curveBetween(a, b, bounds, impact, tableById.get(edge.from)!.level);
      }
      setGeometry(previous => JSON.stringify(previous.paths) === JSON.stringify(paths) && previous.width === bounds.width && previous.height === bounds.height
        ? previous : { width: bounds.width, height: bounds.height, paths });
    };
    const observer = new ResizeObserver(measure); observer.observe(node);
    nodes.current.forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [mode, caseId, impact]);
  useEffect(() => {
    // Newly mounted SMIL children otherwise inherit the old SVG time and skip phases 2/3.
    if (svgPhase.current !== motion.phase) { svg.current?.setCurrentTime?.(0); svgPhase.current = motion.phase; }
    if (motion.paused) svg.current?.pauseAnimations?.(); else svg.current?.unpauseAnimations?.();
  }, [motion.paused, geometry, motion.phase]);

  return <section className={s.lakeConsole} aria-label={t("血缘与影响")}>
    <header className={s.lakeConsoleHead}><div className={s.lakeConsoleTitle}>
      <span className={s.lakeConsoleMark}><ShellIcon name="database" /></span><div><h2>{t("血缘与影响")}</h2><p>{impact ? t("从问题字段追到使用它的业务") : t("选择逻辑表，查看依赖和数据方向")}</p></div>
    </div><div className={s.lakeViewToggle} role="group" aria-label={t("血缘图视图")}>
      {(["impact", "atlas"] as const).map(view => <button key={view} type="button" aria-pressed={mode === view} onClick={() => props.onMode(view)}>{view === "impact" ? t("影响路径") : t("全局图谱")}</button>)}
    </div></header>
    <div className={s.lakeToolbar}>{impact ? <div className={cx(s.lakeCurrentSignal, hasRisk && s.hasRisk)}><span>{rule.code}</span><strong>{t(rule.name)}</strong></div>
      : <div className={s.lakeFilters} role="group" aria-label={t("按业务主题查看血缘")}>{(Object.keys(topicLabels) as Topic[]).map(item => <button key={item} type="button" className={s.lakeChip} aria-pressed={topic === item} onClick={() => props.onTopic(item)}>{t(topicLabels[item])}</button>)}</div>}
      <div className={s.lakeCommands}><button className={cx(s.lakeButton, s.lakePlay)} type="button" onClick={() => { svg.current?.setCurrentTime?.(0); controller.replay(); }}>{t("▷ 播放流转")}</button>
        <button className={s.lakeButton} type="button" aria-pressed={motion.paused} aria-label={motion.paused ? t("继续动效") : t("暂停动效")} onClick={() => motion.paused ? controller.resume() : controller.pause()}>{motion.paused ? t("▷ 继续动效") : t("Ⅱ 暂停动效")}</button></div>
    </div>
    <div className={s.lakeViewport} tabIndex={0} role="region" aria-label={t("可横向滚动的数据血缘图")}>
      <div className={cx(s.lakeDiagram, impact ? s.lakeImpactMode : s.lakeAtlasMode)} ref={diagram} data-motion={motion.paused ? "paused" : "running"}>
        <div className={s.lakeScene} aria-hidden="true"><i /><b /></div>
        <svg ref={svg} className={s.lakeLines} viewBox={`0 0 ${geometry.width} ${geometry.height}`} aria-hidden="true">
          <defs>{colors.map((color, level) => <marker key={level} id={`${markerId}-${level}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M1 1L7 4L1 7" fill="none" stroke={color} strokeWidth="1.15" /></marker>)}</defs>
          {relations.map(edge => {
            const d = geometry.paths[edge.id]; if (!d) return null;
            const level = tableById.get(edge.from)!.level, visible = !selection || selection.links.has(edge.id);
            const flowing = visible && motion.playing && level === motion.phase - 1;
            return <g key={edge.id} className={cx(!visible && s.lakeEdgeDim, flowing && s.lakeEdgeActive)} style={{ "--wire": colors[level] } as CSSProperties}>
              {visible && <path className={s.lakeWireGlow} d={d} />}<path className={s.lakeWire} d={d} markerEnd={`url(#${markerId}-${level})`} />
              {flowing && <><path className={s.lakeWave} d={d} /><circle className={s.lakePacket} r={impact ? 3.6 : 2.3}><animateMotion path={d} dur="2.05s" repeatCount="1" fill="freeze" /></circle>
                {impact && <circle className={cx(s.lakePacket, s.lakePacketTrail)} r="2.1"><animateMotion path={d} dur="2.05s" begin=".22s" repeatCount="1" fill="freeze" /></circle>}</>}
            </g>;
          })}
        </svg>
        {layers.map((layer, level) => <section key={layer.code} className={cx(s.lakeColumn, s[`lake${layer.color[0].toUpperCase()}${layer.color.slice(1)}`], motion.playing && !motion.paused && (level === motion.phase - 1 || level === motion.phase) && s.lakeStageActive)} aria-label={t(layer.name)}>
          <div className={s.lakeColumnTitle}><span>{layer.code}</span><strong>{t(layer.name)}</strong></div>
          <div className={s.lakeNodeStack}>{tables.filter(table => table.level === level && (!impact || (rule.path as readonly string[]).includes(table.id))).map(table => <button
            key={table.id} type="button" id={`lake-node-${table.id}`} data-node-id={table.id} ref={element => { if (element) nodes.current.set(table.id, element); else nodes.current.delete(table.id); }}
            className={cx(s.lakeNode, impact && hasRisk && level === 0 && s.lakeNodeRisk, !!selection && !selection.nodes.has(table.id) && s.lakeNodeDim)}
            aria-pressed={selected === table.id} title={t("{value0} · 逻辑视图/未接入", { value0: table.id })} onClick={() => props.onSelect(table.id)}>
            {impact ? <Hologram level={level} icon={table.glyph} /> : <span className={s.lakeNodeIcon}><ShellIcon name={glyph(table.glyph)} /></span>}
            <span className={s.lakeNodeCopy}><strong>{t(table.name)}</strong><code>{impact ? rule.fields[level] : table.id}</code></span>
          </button>)}</div>
        </section>)}
      </div>
    </div>
    <footer className={s.lakeConsoleFooter}><div className={s.lakeFlowStatus} role="status" aria-live="polite"><i /><span>{motion.paused ? t("动效已暂停") : `${layers[motion.phase - 1]?.code || "ODS"} → ${layers[motion.phase]?.code || "ADS"}`}</span></div>
      <span className={s.meta}>{t("逻辑视图/未接入 · 播放仅为视觉预览")}</span><span className={s.lakeScrollHint}>{t("左右滑动查看链路")}</span></footer>
  </section>;
}
