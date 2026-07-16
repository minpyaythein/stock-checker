/** Header logo: navy rounded square with a package icon + wordmark. */
export function Brand() {
  return (
    <a href="#/" className="brand">
      <span className="brand-mark" aria-hidden="true">
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3 L20 7.5 L20 16.5 L12 21 L4 16.5 L4 7.5 Z" />
          <path d="M4 7.5 L12 12 L20 7.5" />
          <path d="M12 12 L12 21" />
        </svg>
      </span>
      Stock Checker
    </a>
  );
}
