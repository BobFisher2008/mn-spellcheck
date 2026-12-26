/**
 * Ботго, a baby two-humped camel: the child's companion. The same drawing everywhere; CSS classes on
 * the svg (idle, talk, cheer, sleepy) move its parts (app/kids.css).
 */
const INK = "#2b2350";
export const mascot = (cls = "idle") => `<svg viewBox="0 0 200 210" class="botgo ${cls}" aria-hidden="true">
<ellipse cx="104" cy="200" rx="66" ry="7" fill="${INK}" opacity=".14"/>
<g class="b-body">
 <path class="b-tail" d="M158 128c16 2 18 18 12 28" fill="none" stroke="#c07f3c" stroke-width="7" stroke-linecap="round"/><circle class="b-tail" cx="169" cy="158" r="7" fill="#8a5530"/>
 <g fill="#c98a45"><rect x="78" y="150" width="17" height="48" rx="8"/><rect x="134" y="150" width="17" height="48" rx="8"/></g>
 <path d="M58 140c0-24 8-34 22-38 4-22 24-26 32-6 6 8 10 8 16 0 10-18 30-12 32 10 6 6 8 18 8 32 0 24-22 34-54 34s-56-8-56-32z" fill="#efb56a"/>
 <path d="M150 90c6 4 10 10 10 16 6 6 8 18 8 32 0 24-22 34-54 34-10 0-20-1-28-3 50 2 76-26 64-79z" fill="#d99a4e"/>
 <path d="M80 104c2-26 26-30 33-6-8 10-26 12-33 6zM128 96c10-20 32-10 32 12-10 6-26 0-32-12z" fill="#9c5f33"/>
 <path d="M84 98c-2-8 3-14 8-16M96 82c3-6 9-4 12 2M134 92c1-7 7-11 11-10M148 84c6-1 9 5 9 10" stroke="#b9763f" stroke-width="5" stroke-linecap="round" fill="none"/>
 <g fill="#efb56a"><rect x="64" y="152" width="18" height="48" rx="8"/><rect x="120" y="152" width="18" height="48" rx="8"/></g>
 <g fill="#8a5530"><rect x="63" y="190" width="20" height="10" rx="4"/><rect x="119" y="190" width="20" height="10" rx="4"/><rect x="77" y="189" width="19" height="10" rx="4"/><rect x="133" y="189" width="19" height="10" rx="4"/></g>
</g>
<g class="b-head">
 <path d="M42 84c-4 26 4 56 32 62 14 2 20-14 12-26-10-12-8-26-6-40z" fill="#efb56a"/>
 <path d="M48 118c12 10 28 8 40-2l3 11c-12 11-28 12-41 3z" fill="#2f86d6"/><path d="M50 126l-8 22 12-4 6 10 6-24z" fill="#58b7ec"/>
 <path class="b-ear" d="M76 38c8-12 20-12 24-8-2 12-10 18-20 18z" fill="#d99a4e"/><path class="b-ear" d="M30 36C22 24 12 26 8 30c4 10 12 16 22 16z" fill="#d99a4e"/>
 <path d="M52 20c26 0 36 18 34 38-1 10-4 16-6 22-2 14-12 24-30 24S20 92 20 78c-2-8-2-14-2-22 0-22 12-36 34-36z" fill="#efb56a"/>
 <path d="M72 26c12 8 15 20 14 32-1 10-4 16-6 22-2 14-12 24-30 24-4 0-8-1-12-2 30-4 40-40 34-76z" fill="#d99a4e" opacity=".75"/>
 <ellipse cx="48" cy="82" rx="28" ry="20" fill="#ffe3b5"/>
 <path d="M34 26c2-14 14-20 20-18-2 4-1 6 1 8 4-6 12-6 15-2-4 3-4 6-2 10 4 2 5 6 3 9-10-6-26-8-37-7z" fill="#9c5f33"/>
 <g class="b-eyes"><ellipse cx="35" cy="54" rx="6" ry="8" fill="${INK}"/><ellipse cx="67" cy="54" rx="6" ry="8" fill="${INK}"/><circle cx="33" cy="50" r="2.400" fill="#fff"/><circle cx="65" cy="50" r="2.400" fill="#fff"/></g>
 <g class="b-lids" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"><path d="M28 55q7 6 14 0M60 55q7 6 14 0"/></g>
 <path d="M28 41q6-6 13-3M61 38q7-3 13 3" stroke="#8a5530" stroke-width="3.5" stroke-linecap="round" fill="none"/>
 <circle cx="26" cy="70" r="5.500" fill="#ff9f7a" opacity=".8"/><circle cx="72" cy="70" r="5.500" fill="#ff9f7a" opacity=".8"/>
 <path d="M41 74q2-3 4 0M53 74q2-3 4 0" stroke="#8a5530" stroke-width="3" stroke-linecap="round" fill="none"/>
 <path class="b-smile" d="M36 85q12 11 25 0" stroke="${INK}" stroke-width="3.500" stroke-linecap="round" fill="none"/>
 <path class="b-mouth" d="M37 84q12 3 23 0c0 12-6 16-12 16s-11-5-11-16z" fill="${INK}"/><path class="b-mouth" d="M42 95c3-4 9-4 12-1-2 4-10 5-12 1z" fill="#f0708a"/>
</g></svg>`;
