/**
 * ShopPatch UI primitives.
 *
 * Hand-rolled in the spirit of shadcn/ui: unstyled logic + a single palette of
 * CSS variables. No primitive hardcodes a colour — every surface, line and
 * signal reads from `globals.css`, so light/dark and the theme toggle are
 * correct by construction.
 */

export { Alert, Callout, type AlertProps, type AlertTone } from './Alert';
export { Badge, type BadgeProps, type BadgeTone, type BadgeVariant } from './Badge';
export { Button, type ButtonProps } from './Button';
export {
  BUTTON_BASE,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  buttonStyles,
  type ButtonSize,
  type ButtonVariant,
} from './button-styles';
export {
  Card,
  CardBody,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  type CardProps,
} from './Card';
export { Checkbox, type CheckboxProps } from './Checkbox';
export { CodeBlock, type CodeBlockProps } from './CodeBlock';
export { Dialog, type DialogProps, type DialogSize } from './Dialog';
export {
  DiffView,
  diffLines,
  type DiffLine,
  type DiffOp,
  type DiffViewProps,
} from './DiffView';
export { Drawer, type DrawerProps, type DrawerSide, type DrawerWidth } from './Drawer';
export { EmptyState, type EmptyStateProps } from './EmptyState';
export { Field, type FieldChrome, type FieldProps } from './Field';
export { Input, type InputProps } from './Input';
export { ProgressBar, type ProgressBarProps, type ProgressTone } from './ProgressBar';
export { Select, type SelectOption, type SelectProps } from './Select';
export { Skeleton, SkeletonRegion, SkeletonText, type SkeletonProps } from './Skeleton';
export {
  StatTile,
  type StatDirection,
  type StatIntent,
  type StatTileProps,
} from './StatTile';
export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
  type TableProps,
} from './Table';
export {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type TabsContentProps,
  type TabsProps,
  type TabsTriggerProps,
} from './Tabs';
export { Textarea, type TextareaProps } from './Textarea';
export {
  ToastProvider,
  useToast,
  type ToastOptions,
  type ToastTone,
} from './Toast';
export { Tooltip, type TooltipProps, type TooltipSide } from './Tooltip';
export { useMediaQuery } from './use-media-query';
export { AUTOFOCUS_ATTR, useMounted, useOverlay, type OverlayOptions } from './overlay';
