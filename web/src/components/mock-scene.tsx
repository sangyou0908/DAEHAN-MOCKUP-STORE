// 1단계 mock 사진. 대상마다 로고를 놓을 빈 면이 보이는 간단한 장면이다. 2단계에서 생성 이미지로 바뀐다.
import { useId, type ReactNode } from "react";

/** 사진 가로세로비. 면 좌표(퍼센트)와 원근 추정이 이 비율을 기준으로 한다. */
export const PHOTO_ASPECT = 4 / 3;

const W = 400, H = 300;
const FACE = "#f4efe5";
const FACE_EDGE = "#00000018";

const face = (points: string) => <polygon points={points} fill={FACE} stroke={FACE_EDGE} strokeWidth={1} />;

const SCENES: Record<string, (id: string) => ReactNode> = {
  "정면 간판": (id) => (
    <>
      <defs>
        <pattern id={`${id}b`} width={24} height={12} patternUnits="userSpaceOnUse">
          <rect width={24} height={12} fill="#93503a" />
          <path d="M0 .5H24M0 6.5H24M6 0V6M18 6V12" stroke="#6e3525" strokeWidth={1} />
        </pattern>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}b)`} />
      <rect x={128} y={6} width={144} height={34} fill="#232a2e" stroke="#3a2b24" strokeWidth={4} />
      {[110, 290].map((x) => (
        <g key={x} fill="#26282a">
          <path d={`M${x} 56V40h10`} stroke="#26282a" strokeWidth={3} fill="none" />
          <path d={`M${x + 4} 38l12 0 6 10h-24z`} />
          <circle cx={x + 10} cy={50} r={3} fill="#ffd27a" />
        </g>
      ))}
      <rect x={56} y={58} width={288} height={74} rx={3} fill="#3a2a22" />
      {face("62,64 338,64 338,126 62,126")}
      <rect x={44} y={150} width={312} height={150} fill="#4b3022" />
      {[58, 254].map((x) => (
        <g key={x}>
          <rect x={x} y={164} width={88} height={136} fill="#2b2420" />
          <circle cx={x + 26} cy={196} r={9} fill="#f4bd5c" opacity={0.85} />
          <circle cx={x + 62} cy={212} r={6} fill="#f4bd5c" opacity={0.7} />
        </g>
      ))}
      <rect x={160} y={170} width={80} height={130} fill="#5a3a28" />
      <rect x={170} y={182} width={60} height={70} fill="#2b2420" />
    </>
  ),

  돌출간판: (id) => (
    <>
      <defs>
        <linearGradient id={`${id}s`} x2="0" y2="1">
          <stop offset="0" stopColor="#c9dfec" />
          <stop offset="1" stopColor="#eef3f4" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}s)`} />
      <rect x={250} y={70} width={150} height={200} fill="#c4bdb2" />
      <rect x={272} y={96} width={40} height={52} fill="#8b9aa3" />
      <rect x={336} y={96} width={40} height={52} fill="#8b9aa3" />
      <polygon points="0,0 170,34 170,272 0,300" fill="#d9cfbf" />
      <polygon points="18,40 70,50 70,112 18,106" fill="#6d7d87" />
      <polygon points="96,56 140,64 140,118 96,114" fill="#6d7d87" />
      <polygon points="30,170 120,178 120,280 30,292" fill="#5b4636" />
      <polygon points="0,300 170,272 400,272 400,300" fill="#9b958b" />
      <path d="M170 74H196M170 92L196 74" stroke="#2c2c2c" strokeWidth={4} />
      <polygon points="188,64 302,74 302,192 188,200" fill="#2d2d2d" />
      {face("195,72 295,81 295,185 195,192")}
    </>
  ),

  입간판: () => (
    <>
      <rect width={W} height={212} fill="#e6dccb" />
      <rect x={36} y={30} width={150} height={150} fill="#a9bcc2" stroke="#4d4036" strokeWidth={6} />
      <rect x={232} y={36} width={104} height={176} fill="#6e5544" />
      <circle cx={318} cy={128} r={4} fill="#d9c08a" />
      <rect y={212} width={W} height={88} fill="#bbb3a6" />
      <path d="M0 250H400M0 282H400M60 212L40 300M160 212L150 300M260 212L268 300M360 212L380 300" stroke="#a69e90" strokeWidth={2} />
      <ellipse cx={200} cy={262} rx={96} ry={10} fill="#0000002a" />
      <rect x={184} y={66} width={32} height={12} rx={4} fill="#3b3129" />
      <polygon points="148,76 252,76 282,262 118,262" fill="#3b3129" />
      {face("160,90 240,90 264,246 136,246")}
    </>
  ),

  "외벽 표지판": () => (
    <>
      <rect width={W} height={H} fill="#d6dde0" />
      <polygon points="0,0 400,42 400,262 0,300" fill="#b8b4ad" />
      {[60, 150, 250, 340].map((x, i) => (
        <g key={x} fill="#9c978f">
          <circle cx={x} cy={30 + i * 4} r={2.5} />
          <circle cx={x} cy={250 - i * 3} r={2.5} />
        </g>
      ))}
      <polygon points="0,300 400,262 400,300" fill="#8e887e" />
      <polygon points="282,110 344,116 344,264 282,270" fill="#4a4f53" />
      <polygon points="82,90 238,104 238,188 82,200" fill="#b89d5e" />
      {face("92,100 228,112 228,178 92,190")}
      {[[88, 96], [233, 108], [233, 183], [88, 195]].map(([x, y]) => (
        <circle key={x * y} cx={x} cy={y} r={2} fill="#6f5a2c" />
      ))}
    </>
  ),

  유리창: (id) => (
    <>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e4eef1" />
          <stop offset="1" stopColor="#c3d4da" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x={60} y={50} width={280} height={190} />
        </clipPath>
      </defs>
      <rect width={W} height={H} fill="#efe9df" />
      <rect x={50} y={40} width={300} height={210} fill="#2e2e2e" />
      <rect x={60} y={50} width={280} height={190} fill={`url(#${id}g)`} />
      <g clipPath={`url(#${id}c)`} fill="#ffffff">
        <polygon points="130,50 176,50 96,240 50,240" opacity={0.35} />
        <polygon points="200,50 214,50 134,240 120,240" opacity={0.3} />
        <rect x={70} y={200} width={70} height={40} fill="#5b6a70" opacity={0.18} />
        <rect x={250} y={190} width={80} height={50} fill="#5b6a70" opacity={0.18} />
      </g>
      <rect x={44} y={250} width={312} height={9} fill="#d4ccbf" />
      <rect y={259} width={W} height={41} fill="#c9c1b4" />
    </>
  ),

  메뉴판: (id) => (
    <>
      <defs>
        <pattern id={`${id}t`} width={20} height={20} patternUnits="userSpaceOnUse">
          <rect width={20} height={20} fill="#f3f3ef" />
          <path d="M0 .5H20M.5 0V20" stroke="#d6d6cf" strokeWidth={1} />
        </pattern>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}t)`} />
      <path d="M130 0L118 50M270 0L284 58" stroke="#5c4a3a" strokeWidth={2} />
      <polygon points="100,46 302,56 302,234 100,242" fill="#6c4b32" />
      {face("110,56 292,65 292,225 110,232")}
      <rect y={256} width={W} height={44} fill="#87664b" />
      <rect y={256} width={W} height={6} fill="#6d503a" />
    </>
  ),

  명함: () => (
    <>
      <rect width={W} height={H} fill="#b98a5d" />
      <path d="M-60 300L90 0M60 300L170 0M180 300L250 0M300 300L330 0M420 300L410 0" stroke="#9d7049" strokeWidth={3} />
      <ellipse cx={332} cy={92} rx={48} ry={32} fill="#efe9e0" />
      <ellipse cx={332} cy={86} rx={34} ry={22} fill="#ffffff" />
      <ellipse cx={332} cy={86} rx={26} ry={16} fill="#6a4329" />
      <polygon points="116,128 292,110 320,206 134,232" fill="#00000030" />
      <polygon points="110,122 286,104 314,200 128,226" fill="#fbfaf6" stroke="#e2dccf" strokeWidth={1} />
      <path d="M40 250L170 214" stroke="#2c3440" strokeWidth={6} strokeLinecap="round" />
    </>
  ),

  "종이 쇼핑백": () => (
    <>
      <rect width={W} height={H} fill="#ebe5da" />
      <rect y={240} width={W} height={60} fill="#d8cfc0" />
      <ellipse cx={214} cy={274} rx={110} ry={10} fill="#0000002a" />
      <path d="M166 96C166 36 234 36 234 96" stroke="#5f4428" strokeWidth={5} fill="none" />
      <polygon points="272,92 306,104 306,262 274,272" fill="#ad8650" />
      <polygon points="130,94 272,92 274,272 128,274" fill="#c9a46b" />
      <polygon points="130,94 272,92 268,106 134,108" fill="#b18c56" />
      {face("142,120 260,119 261,250 141,251")}
    </>
  ),
};

const FALLBACK = () => (
  <>
    <rect width={W} height={H} fill="#d9d4cb" />
    {face("80,70 320,70 320,200 80,200")}
  </>
);

/** 대상(target)별 mock 장면. 장식이므로 보조 기술에는 숨긴다. */
export function MockScene({ target, className = "" }: { target: string; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className={className}>
      {(SCENES[target] ?? FALLBACK)(id)}
    </svg>
  );
}
