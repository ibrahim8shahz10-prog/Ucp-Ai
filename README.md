<div align="center">
  <svg width="100%" height="190" viewBox="0 0 820 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="UCP AI Assistant">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#070b14"/>
        <stop offset="50%" stop-color="#0d1629"/>
        <stop offset="100%" stop-color="#070b14"/>
      </linearGradient>
      <linearGradient id="neon" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#00f5d4"/>
        <stop offset="50%" stop-color="#4ea8de"/>
        <stop offset="100%" stop-color="#b5179e"/>
      </linearGradient>
      <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="6" result="blur"/>
        <feMerge>
          <feMergeNode in="blur"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </defs>

    <!-- Frame -->
    <rect x="6" y="6" width="808" height="178" rx="22" fill="url(#bg)" stroke="url(#neon)" stroke-width="2"/>

    <!-- Animated light sweep -->
    <rect x="6" y="6" width="808" height="178" rx="22" fill="none" stroke="#00f5d4" stroke-width="2"
          stroke-dasharray="140 680" filter="url(#glow)">
      <animate attributeName="stroke-dashoffset" from="0" to="-820" dur="5s" repeatCount="indefinite"/>
    </rect>

    <!-- Ambient orbs -->
    <circle cx="120" cy="95" r="46" fill="#00f5d4" opacity="0.12">
      <animate attributeName="r" values="40;56;40" dur="3.6s" repeatCount="indefinite"/>
    </circle>
    <circle cx="700" cy="95" r="42" fill="#b5179e" opacity="0.14">
      <animate attributeName="r" values="36;54;36" dur="4.2s" repeatCount="indefinite"/>
    </circle>

    <!-- Minimal text -->
    <text x="410" y="86" text-anchor="middle" fill="#ffffff" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif"
          font-size="42" font-weight="800" letter-spacing="6" filter="url(#glow)">UCP AI</text>
    <text x="410" y="124" text-anchor="middle" fill="#9be7ff" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif"
          font-size="14" letter-spacing="4">ALWAYS ON · ZERO SLEEP</text>

    <!-- Pulse bar -->
    <line x1="290" y1="148" x2="530" y2="148" stroke="url(#neon)" stroke-width="2.5" stroke-linecap="round">
      <animate attributeName="opacity" values="0.35;1;0.35" dur="2.2s" repeatCount="indefinite"/>
    </line>
  </svg>
</div>
