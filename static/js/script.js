
document.addEventListener("DOMContentLoaded", function () {

    // =====================================
    // 1. GET HTML ELEMENTS
    // =====================================

    const locationButton = document.getElementById("location-button");
    const policeButton = document.getElementById("police-button");

    const locationStatus = document.getElementById("location-status");
    const policeStatus = document.getElementById("police-status");

    const policeList = document.getElementById("police-list");
    const mapElement = document.getElementById("map");

    // Check required elements
    if (
        !locationButton ||
        !policeButton ||
        !locationStatus ||
        !policeStatus ||
        !mapElement
    ) {
        console.error("Required dashboard elements are missing.");
        return;
    }

    // =====================================
    // 2. CHECK LEAFLET LIBRARY
    // =====================================

    if (typeof L === "undefined") {
        locationStatus.textContent =
            "Map library failed to load. Check your internet connection.";
        return;
    }

    // =====================================
    // 3. INITIALIZE MAP
    // =====================================

    const map = L.map("map").setView([12.9716, 77.5946], 12);

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 19
        }
    ).addTo(map);

    // =====================================
    // 4. VARIABLES
    // =====================================

    let currentLocation = null;
    let currentMarker = null;
    let policeMarkers = [];

    // =====================================
    // 5. DISTANCE CALCULATION
    // =====================================

    function calculateDistance(lat1, lon1, lat2, lon2) {

        const earthRadius = 6371;

        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;

        const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) *
            Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;

        const c = 2 * Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

        return earthRadius * c;
    }

    // =====================================
    // 6. CLEAR POLICE MARKERS
    // =====================================

    function clearPoliceMarkers() {

        policeMarkers.forEach(function (marker) {
            map.removeLayer(marker);
        });

        policeMarkers = [];

        if (policeList) {
            policeList.innerHTML = "";
        }
    }

    // =====================================
    // 7. SHOW CURRENT LOCATION
    // =====================================

    locationButton.addEventListener("click", function () {

        if (!navigator.geolocation) {

            locationStatus.textContent =
                "Your browser does not support location.";

            return;
        }

        locationButton.disabled = true;

        locationStatus.textContent =
            "Requesting your current location...";

        navigator.geolocation.getCurrentPosition(

            function (position) {

                const lat = position.coords.latitude;
                const lon = position.coords.longitude;

                currentLocation = {
                    lat: lat,
                    lon: lon
                };

                // Move map to current location
                map.setView([lat, lon], 15);

                // Remove old location marker
                if (currentMarker) {
                    map.removeLayer(currentMarker);
                }

                // Add current location marker
                currentMarker = L.marker([lat, lon])
                    .addTo(map)
                    .bindPopup("<b>Your Current Location</b>")
                    .openPopup();

                locationStatus.textContent =
                    "Location found successfully!";

                policeStatus.textContent =
                    "Click Find Nearby Police Stations.";

                // Clear old station results
                clearPoliceMarkers();

                locationButton.disabled = false;

                setTimeout(function () {
                    map.invalidateSize(true);
                }, 500);

            },

            function (error) {

                const errorMessages = {
                    1: "Location permission denied. Allow location in browser settings.",
                    2: "Location information is unavailable.",
                    3: "Location request timed out. Try again."
                };

                locationStatus.textContent =
                    errorMessages[error.code] ||
                    "Unable to get your location.";

                locationButton.disabled = false;

            },

            {
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0
            }
        );

    });

    // =====================================
    // 8. FIND NEARBY POLICE STATIONS
    // =====================================

    policeButton.addEventListener("click", async function () {

        // Check current location
        if (!currentLocation) {

            policeStatus.textContent =
                "First click Show My Current Location.";

            return;
        }

        policeButton.disabled = true;

        policeStatus.textContent =
            "Searching nearby police stations...";

        clearPoliceMarkers();

        const lat = currentLocation.lat;
        const lon = currentLocation.lon;

        // OpenStreetMap Overpass query
        const query = `
            [out:json][timeout:25];
            (
                node["amenity"="police"](around:5000,${lat},${lon});
                way["amenity"="police"](around:5000,${lat},${lon});
                relation["amenity"="police"](around:5000,${lat},${lon});
            );
            out center;
        `;

        try {

            // Request police station data
            const response = await fetch(
                "https://overpass-api.de/api/interpreter",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/x-www-form-urlencoded"
                    },

                    body: "data=" + encodeURIComponent(query)
                }
            );

            if (!response.ok) {
                throw new Error(
                    "Police station server returned an error."
                );
            }

            const data = await response.json();

            const stations = [];

            // =====================================
            // 9. PROCESS STATION DATA
            // =====================================

            if (!data.elements || !Array.isArray(data.elements)) {
                throw new Error("Invalid police station data.");
            }

            data.elements.forEach(function (place) {

                const stationLat =
                    place.lat ?? place.center?.lat;

                const stationLon =
                    place.lon ?? place.center?.lon;

                if (
                    stationLat == null ||
                    stationLon == null
                ) {
                    return;
                }

                const name =
                    place.tags?.name || "Police Station";

                const distance = calculateDistance(
                    lat,
                    lon,
                    stationLat,
                    stationLon
                );

                stations.push({
                    name: name,
                    lat: stationLat,
                    lon: stationLon,
                    distance: distance
                });

            });

            // Sort nearest station first
            stations.sort(function (a, b) {
                return a.distance - b.distance;
            });

            // =====================================
            // 10. DISPLAY POLICE STATIONS
            // =====================================

            stations.forEach(function (station) {

                // Create map marker
                const marker = L.marker([
                    station.lat,
                    station.lon
                ]).addTo(map);

                marker.bindPopup(
                    "<b>" + station.name + "</b><br>" +
                    "Approx. " +
                    station.distance.toFixed(2) +
                    " km away"
                );

                policeMarkers.push(marker);

                // Create station list item
                const item = document.createElement("div");

                item.className = "request-item";

                const details = document.createElement("div");

                const stationName =
                    document.createElement("strong");

                stationName.textContent = station.name;

                const distanceText =
                    document.createElement("p");

                distanceText.textContent =
                    "Approximately " +
                    station.distance.toFixed(2) +
                    " km away";

                details.appendChild(stationName);
                details.appendChild(distanceText);

                // View on Map button
                const viewButton =
                    document.createElement("button");

                viewButton.type = "button";

                viewButton.className =
                    "dashboard-button";

                viewButton.textContent = "View on Map";

                viewButton.addEventListener(
                    "click",
                    function () {

                        map.setView(
                            [station.lat, station.lon],
                            16
                        );

                        marker.openPopup();

                    }
                );

                item.appendChild(details);
                item.appendChild(viewButton);

                if (policeList) {
                    policeList.appendChild(item);
                }

            });

            // =====================================
            // 11. FIT MAP TO ALL MARKERS
            // =====================================

            if (stations.length > 0) {

                policeStatus.textContent =
                    "Found " +
                    stations.length +
                    " mapped police station(s) within approximately 5 km.";

                const allMarkers = [];

                if (currentMarker) {
                    allMarkers.push(currentMarker);
                }

                allMarkers.push(...policeMarkers);

                const markerGroup =
                    L.featureGroup(allMarkers);

                map.fitBounds(
                    markerGroup.getBounds().pad(0.15)
                );

            } else {

                policeStatus.textContent =
                    "No mapped police stations found within approximately 5 km.";

            }

        } catch (error) {

            console.error(
                "Police station search error:",
                error
            );

            policeStatus.textContent =
                "Unable to load police station data. Please try again later.";

        } finally {

            policeButton.disabled = false;

            setTimeout(function () {
                map.invalidateSize(true);
            }, 500);

        }

    });

    // =====================================
    // 12. MAP RESIZE FIX
    // =====================================

    window.addEventListener("resize", function () {
        map.invalidateSize(true);
    });

    setTimeout(function () {
        map.invalidateSize(true);
    }, 1000);

    console.log("RakshanBala dashboard JavaScript loaded successfully.");

});
