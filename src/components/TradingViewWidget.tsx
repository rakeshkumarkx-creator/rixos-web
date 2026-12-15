"use client";

import React, { useEffect, useRef } from "react";

declare global {
  interface Window {
    TradingView?: {
      widget: new (config: Record<string, unknown>) => void;
    };
  }
}

export default function TradingViewWidget() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const initWidget = () => {
      if (!window.TradingView || !containerRef.current) return;
      containerRef.current.innerHTML = "";
      const theme =
        localStorage.getItem("rixos-theme") === "light" ? "light" : "dark";
      new window.TradingView.widget({
        autosize: true,
        symbol: "BINANCE:BTCUSDT",
        interval: "60",
        timezone: "Etc/UTC",
        theme,
        style: "1",
        locale: "en",
        enable_publishing: false,
        allow_symbol_change: true,
        container_id: "tradingview_rixos",
      });
    };

    if (window.TradingView) {
      initWidget();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/tv.js";
    script.async = true;
    script.onload = initWidget;
    document.body.appendChild(script);
  }, []);

  return (
    <div className="tradingview-glass-wrap reveal">
      <div
        className="tradingview-widget-container"
        style={{ height: "400px", width: "100%" }}
      >
        <div
          id="tradingview_rixos"
          ref={containerRef}
          style={{ height: "400px", width: "100%" }}
        />
      </div>
    </div>
  );
}
