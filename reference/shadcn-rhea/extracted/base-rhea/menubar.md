#### `Menubar`  (data-slot: menubar)
- `flex h-8 items-center rounded-2xl border p-[3px]`

#### `MenubarMenu`  (data-slot: menubar-menu)

#### `MenubarGroup`  (data-slot: menubar-group)

#### `MenubarPortal`  (data-slot: menubar-portal)

#### `MenubarTrigger`  (data-slot: menubar-trigger)
- `flex items-center rounded-2xl px-1.5 py-[2px] text-sm font-medium outline-hidden select-none hover:bg-muted aria-expanded:bg-muted`

#### `MenubarContent`  (data-slot: menubar-content)
- `cn-menu-target cn-menu-translucent min-w-36 rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95`

#### `MenubarItem`  (data-slot: menubar-item)
- `group/menubar-item min-h-7 gap-2 rounded-xl px-2 py-1.5 text-sm focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive!`

#### `MenubarCheckboxItem`  (data-slot: menubar-checkbox-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-7 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0`
- `pointer-events-none absolute left-1.5 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4`

#### `MenubarRadioGroup`  (data-slot: menubar-radio-group)

#### `MenubarRadioItem`  (data-slot: menubar-radio-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-7 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute left-1.5 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4`

#### `MenubarLabel`  (data-slot: menubar-label)
- `px-2 py-1 text-sm text-muted-foreground data-inset:pl-7`

#### `MenubarSeparator`  (data-slot: menubar-separator)
- `-mx-1 my-1 h-px bg-border/50`

#### `MenubarShortcut`  (data-slot: menubar-shortcut)
- `ml-auto text-xs tracking-widest text-muted-foreground group-focus/menubar-item:text-accent-foreground`

#### `MenubarSub`  (data-slot: menubar-sub)

#### `MenubarSubTrigger`  (data-slot: menubar-sub-trigger)
- `min-h-7 gap-2 rounded-xl px-2 py-1.5 text-sm focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-open:bg-accent data-open:text-accent-foreground [&_svg:not([class*='size-'])]:size-4`

#### `MenubarSubContent`  (data-slot: menubar-sub-content)
- `cn-menu-target cn-menu-translucent min-w-32 rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`

