import * as React from "react";
import { Link as RouterLink, type LinkProps } from "react-router-dom";

type NextLinkProps = Omit<LinkProps, "to"> & {
  href: string;
  prefetch?: boolean;
  legacyBehavior?: boolean;
};

/**
 * `next/link` compatibility shim. The migration keeps the existing markup and
 * swaps the navigation primitive underneath it.
 */
const Link = React.forwardRef<HTMLAnchorElement, NextLinkProps>(
  function Link({ href, prefetch: _prefetch, legacyBehavior: _legacy, ...props }, ref) {
    return <RouterLink ref={ref} to={href} {...props} />;
  },
);

export default Link;
