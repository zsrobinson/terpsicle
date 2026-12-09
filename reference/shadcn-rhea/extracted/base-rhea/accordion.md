#### `Accordion`  (data-slot: accordion)
- `flex w-full flex-col overflow-hidden rounded-2xl border`

#### `AccordionItem`  (data-slot: accordion-item)
- `not-last:border-b data-open:bg-muted/50`

#### `AccordionTrigger`  (data-slot: accordion-trigger, accordion-trigger-icon)  icons: ChevronDownIcon, ChevronUpIcon
- `flex`
- `group/accordion-trigger relative flex flex-1 items-start justify-between gap-6 border border-transparent p-4 text-left text-sm font-medium transition-all outline-none hover:underline aria-disabled:pointer-events-none aria-disabled:opacity-50 **:data-[slot=accordion-trigger-icon]:ml-auto **:data-[slot=accordion-trigger-icon]:size-4 **:data-[slot=accordion-trigger-icon]:text-muted-foreground`
- `pointer-events-none shrink-0 group-aria-expanded/accordion-trigger:hidden`
- `pointer-events-none hidden shrink-0 group-aria-expanded/accordion-trigger:inline`

#### `AccordionContent`  (data-slot: accordion-content)
- `overflow-hidden px-4 text-sm data-open:animate-accordion-down data-closed:animate-accordion-up`
- `h-(--accordion-panel-height) pt-0 pb-4 data-ending-style:h-0 data-starting-style:h-0 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4`

