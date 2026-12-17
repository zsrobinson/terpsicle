#### `useSidebar`

#### `SidebarProvider`  (data-slot: sidebar-wrapper)
- `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
- `group/sidebar-wrapper flex min-h-svh w-full has-data-[variant=inset]:bg-sidebar`

#### `Sidebar`  (data-slot: sidebar, sidebar-gap, sidebar-container, sidebar-inner)
- `inset`
- `flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground`
- `w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden`
- `sr-only`
- `flex h-full w-full flex-col`
- `group peer hidden text-sidebar-foreground md:block`
- `relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear`
- `group-data-[collapsible=offcanvas]:w-0`
- `group-data-[side=right]:rotate-180`
- `inset`
- `group-data-[collapsible=icon]:w-(--sidebar-width-icon)`
- `fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear data-[side=left]:left-0 data-[side=left]:group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)] data-[side=right]:right-0 data-[side=right]:group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)] md:flex`
- `inset`
- `p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]`
- `group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l`
- `flex size-full flex-col bg-sidebar group-data-[variant=floating]:rounded-2xl group-data-[variant=floating]:shadow-sm group-data-[variant=floating]:ring-1 group-data-[variant=floating]:ring-sidebar-border`

#### `SidebarTrigger`  (data-slot: sidebar-trigger)  icons: PanelLeftIcon
- `cn-rtl-flip`
- `sr-only`

#### `SidebarRail`  (data-slot: sidebar-rail)
- `absolute inset-y-0 z-20 hidden w-4 transition-all ease-linear group-data-[side=left]:-right-4 group-data-[side=right]:left-0 after:absolute after:inset-y-0 after:start-1/2 after:w-[2px] hover:after:bg-sidebar-border sm:flex ltr:-translate-x-1/2 rtl:-translate-x-1/2`
- `in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize`
- `[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize`
- `group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full hover:group-data-[collapsible=offcanvas]:bg-sidebar`
- `[[data-side=left][data-collapsible=offcanvas]_&]:-right-2`
- `[[data-side=right][data-collapsible=offcanvas]_&]:-left-2`

#### `SidebarInset`  (data-slot: sidebar-inset)
- `relative flex w-full flex-1 flex-col bg-background md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-2xl md:peer-data-[variant=inset]:shadow-sm md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2`

#### `SidebarInput`  (data-slot: sidebar-input)
- `h-8 w-full bg-input/50 shadow-none`

#### `SidebarHeader`  (data-slot: sidebar-header)
- `flex flex-col gap-2 p-2 [--radius:var(--radius-xl)]`

#### `SidebarFooter`  (data-slot: sidebar-footer)
- `flex flex-col gap-2 p-2`

#### `SidebarSeparator`  (data-slot: sidebar-separator)
- `mx-2 w-auto bg-sidebar-border`

#### `SidebarContent`  (data-slot: sidebar-content)
- `no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-auto [--radius:var(--radius-xl)] group-data-[collapsible=icon]:overflow-hidden`

#### `SidebarGroup`  (data-slot: sidebar-group)
- `group`
- `relative flex w-full min-w-0 flex-col p-2`

#### `SidebarGroupLabel`
- `flex h-8 shrink-0 items-center rounded-xl px-3 text-xs font-medium text-sidebar-foreground/70 ring-sidebar-ring outline-hidden transition-[margin,opacity] duration-200 ease-linear group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0 focus-visible:ring-3 [&>svg]:size-4 [&>svg]:shrink-0`
- slot: `sidebar-group-label`
- sidebar: `group-label`

#### `SidebarGroupAction`
- `absolute top-3.5 right-3 flex aspect-square w-5 items-center justify-center rounded-xl p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0`
- slot: `sidebar-group-action`
- sidebar: `group-action`

#### `SidebarGroupContent`  (data-slot: sidebar-group-content)
- `group-content`
- `w-full text-sm`

#### `SidebarMenu`  (data-slot: sidebar-menu)
- `flex w-full min-w-0 flex-col gap-0.5`

#### `SidebarMenuItem`  (data-slot: sidebar-menu-item)
- `group/menu-item relative`

#### `sidebarMenuButtonVariants`
- `peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-xl px-3 py-2 text-left text-sm whitespace-nowrap ring-sidebar-ring outline-hidden transition-[width,height,padding] duration-200 group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-open:hover:bg-sidebar-accent data-open:hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate`
- default: `hover:bg-sidebar-accent hover:text-sidebar-accent-foreground`
- outline: `bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]`
- default: `h-8 text-sm`
- sm: `h-7 text-xs`
- lg: `h-12 px-3 text-sm group-data-[collapsible=icon]:p-0!`

#### `SidebarMenuButton`

#### `SidebarMenuAction`
- `absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-xl p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0`
- `group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 peer-data-active/menu-button:text-sidebar-accent-foreground aria-expanded:opacity-100 md:opacity-0`

#### `SidebarMenuBadge`  (data-slot: sidebar-menu-badge)
- `pointer-events-none absolute right-1 flex h-5 min-w-5 items-center justify-center rounded-xl px-1 text-xs font-medium text-sidebar-foreground tabular-nums select-none group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 peer-data-active/menu-button:text-sidebar-accent-foreground`

#### `SidebarMenuSkeleton`  (data-slot: sidebar-menu-skeleton)
- `flex h-8 items-center gap-2 rounded-xl px-2`
- `size-4 rounded-xl`
- `h-4 max-w-(--skeleton-width) flex-1`

#### `SidebarMenuSub`  (data-slot: sidebar-menu-sub)
- `mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5 group-data-[collapsible=icon]:hidden`

#### `SidebarMenuSubItem`  (data-slot: sidebar-menu-sub-item)
- `group/menu-sub-item relative`

#### `SidebarMenuSubButton`
- `flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-xl px-3 text-sidebar-foreground ring-sidebar-ring outline-hidden group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[size=md]:text-sm data-[size=sm]:text-xs data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground`

