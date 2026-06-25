"use client";

import { useMediaQuery } from "@mui/material";
import { createContext, type ReactNode, useContext } from "react";

interface DeviceContextType {
  isMobile: boolean;
}

const DeviceContext = createContext<DeviceContextType | undefined>(undefined);

export const DeviceProvider = ({ children }: { children: ReactNode }) => {
  const isMobile = useMediaQuery("(max-width: 900px)", { noSsr: true });

  return <DeviceContext.Provider value={{ isMobile }}>{children}</DeviceContext.Provider>;
};

export const useDevice = () => {
  const context = useContext(DeviceContext);
  if (context === undefined) {
    throw new Error("useDevice must be used within a DeviceProvider");
  }
  return context;
};
