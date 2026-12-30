// With a role, the circle has that role's colour, whoever is looking at it.
export default function Avatar({ name, role = '' }) {
  const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  return <span className={`avatar ${role && `role-${role}`}`} aria-hidden="true">{initials}</span>;
}
