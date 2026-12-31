import { Avatar, AvatarFallback } from "@/components/ui/avatar";

/** The first letters of the first two words of the name. */
const initials = (name: string) => name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join("");

/** The name is always written beside it, or on its button. */
export function UserMark({ name, size }: { name: string; size?: "sm" | "lg" }) {
  return (
    <Avatar size={size} aria-hidden>
      <AvatarFallback className="bg-primary font-semibold text-primary-foreground group-data-[size=sm]/avatar:text-[0.6rem]">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
