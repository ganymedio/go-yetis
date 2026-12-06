"use client";

import { useCallback, useEffect, useState } from "react";
import type { Coordinates } from "../lib/geo/distance";

const GPS_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 2000,
  timeout: 12000,
};

function gpsFailure(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission was denied. Allow it for this site in the browser settings, then try again.";
  }
  if (error.code === error.TIMEOUT) {
    return "The browser did not return your location in time.";
  }
  return "This device did not provide a location.";
}

export function usePlayerLocation() {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [following, setFollowing] = useState(true);
  const [sharing, setSharing] = useState(false);

  const applyFix = useCallback((position: GeolocationPosition) => {
    setGpsError(null);
    setAccuracy(position.coords.accuracy);
    setCoords({
      lat: position.coords.latitude,
      lon: position.coords.longitude,
    });
  }, []);

  const requestGps = useCallback(() => {
    setGpsError(null);
    setFollowing(true);
    setSharing(true);
    if (!("geolocation" in navigator)) {
      setGpsError("This browser has no location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(applyFix, (error) => setGpsError(gpsFailure(error)), GPS_OPTIONS);
  }, [applyFix]);

  const stopLocation = useCallback(() => {
    setSharing(false);
    setCoords(null);
    setAccuracy(null);
    setGpsError(
      "This page stopped using your location. The browser may still allow this site until you change it in the site settings.",
    );
    const permissions = navigator.permissions as Permissions & {
      revoke?: (descriptor: PermissionDescriptor) => Promise<PermissionStatus>;
    };
    if (typeof permissions?.revoke === "function") {
      void permissions.revoke({ name: "geolocation" }).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (!sharing || !("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      applyFix,
      (error) => setGpsError(gpsFailure(error)),
      GPS_OPTIONS,
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [applyFix, sharing]);

  return {
    coords,
    accuracy,
    gpsError,
    following,
    setFollowing,
    requestGps,
    stopLocation,
  };
}
