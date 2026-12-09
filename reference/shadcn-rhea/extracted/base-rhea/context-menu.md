#### `ContextMenu`  (data-slot: context-menu)

#### `ContextMenuPortal`  (data-slot: context-menu-portal)

#### `ContextMenuTrigger`  (data-slot: context-menu-trigger)
- `select-none`

#### `ContextMenuContent`  (data-slot: context-menu-content)
- `isolate z-50 outline-none`
- `cn-menu-target cn-menu-translucent z-50 max-h-(--available-height) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`

#### `ContextMenuGroup`  (data-slot: context-menu-group)

#### `ContextMenuLabel`  (data-slot: context-menu-label)
- `px-2 py-1 text-xs text-muted-foreground data-inset:pl-7`

#### `ContextMenuItem`  (data-slot: context-menu-item)
- `group/context-menu-item relative flex min-h-7 cursor-default items-center gap-2 rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus:*:[svg]:text-accent-foreground data-[variant=destructive]:*:[svg]:text-destructive`

#### `ContextMenuSub`  (data-slot: context-menu-sub)

#### `ContextMenuSubTrigger`  (data-slot: context-menu-sub-trigger)  icons: ChevronRightIcon
- `flex min-h-7 cursor-default items-center rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `cn-rtl-flip ml-auto`

#### `ContextMenuSubContent`  (data-slot: context-menu-sub-content)
- `cn-menu-target cn-menu-translucent shadow-lg`

#### `ContextMenuCheckboxItem`  (data-slot: context-menu-checkbox-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2`

#### `ContextMenuRadioGroup`  (data-slot: context-menu-radio-group)

#### `ContextMenuRadioItem`  (data-slot: context-menu-radio-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2`

#### `ContextMenuSeparator`  (data-slot: context-menu-separator)
- `-mx-1 my-1 h-px bg-border/50`

#### `ContextMenuShortcut`  (data-slot: context-menu-shortcut)
- `ml-auto text-xs tracking-widest text-muted-foreground group-focus/context-menu-item:text-accent-foreground`

