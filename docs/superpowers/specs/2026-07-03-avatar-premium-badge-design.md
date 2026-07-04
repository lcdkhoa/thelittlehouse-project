# Design Spec: Avatar Premium Badges

## Goal

Add a clear but subtle visual badge (`PREM` or `ULTRA`) on the top-right corner of the user's avatar in the header to indicate their active subscription tier.

## Requirements

- Render `PREM` badge when `planKey` is `premium`.
- Render `ULTRA` badge when `planKey` is `ultra`.
- Render nothing for other plan keys (e.g. `free` or guest).
- Small, delicate font size (`8px`), bold (`700`), uppercase.
- Aesthetic matching Google's premium badges: outlined, translucent background, clear and legible.
- Colors:
  - Premium: `#E3B341` (gold), background `rgba(227, 179, 65, 0.08)`
  - Ultra: `#39C0E0` (cyan), background `rgba(57, 192, 224, 0.08)`
- Position: Top-right overlap of the `Avatar` component inside the `<Badge>` wrapper.

## Proposed Changes

### Component: [HeaderAuth.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Header/components/HeaderAuth.tsx)

- Dynamically calculate the badge text, color, and background based on `planKey` from `useEntitlements()`.
- Pass this custom JSX pill into the `badgeContent` prop of MUI's `<Badge>` component.
- Apply custom styling to the custom JSX pill.
