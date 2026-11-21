"use client";

import { Grid, Typography } from "@mui/material";
import Image from "next/image";
import ButtonWithLink from "@/components/Buttons/ButtonWithLink";

// This page can render without the root layout (server-action not-found path),
// so it must not depend on any React context provider.
export default function NotFound() {
  return (
    <Grid
      container
      sx={{
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        height: "100%",
        "& img": { maxHeight: { xs: "40vh", md: "65vh" } },
      }}
    >
      <Grid sx={{ alignContent: "center" }}>
        <Image
          src="/images/backgrounds/not-found.png"
          alt="Under Construction"
          width={800}
          height={600}
          style={{
            objectFit: "scale-down",
            width: "auto",
          }}
        />
      </Grid>
      <Grid sx={{ alignContent: "center" }}>
        <Typography variant="body1" color="text.primary">
          You are lost ...
        </Typography>
        <ButtonWithLink url={"/"} onTarget={false}>
          <Typography variant="body1" color="text.primary">
            Click here to Go back Home
          </Typography>
        </ButtonWithLink>
      </Grid>
    </Grid>
  );
}
