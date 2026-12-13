(function () {
  const kinds = {
    historic: { label: "Historic", color: "#8f3d2b" },
    sacred: { label: "Sacred", color: "#9a7424" },
    nature: { label: "Nature", color: "#2c6b4a" },
    coast: { label: "Coast", color: "#1d6786" }
  };

  const map = L.map("map", { zoomControl: false, minZoom: 5 }).setView([31.24, 36.55], 7);
  map.attributionControl.setPrefix(false);
  map.createPane("labels");
  map.getPane("labels").style.zIndex = 350;
  map.getPane("labels").style.pointerEvents = "none";
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18,
    attribution: 'Imagery &copy; <a href="https://www.esri.com/">Esri</a>'
  }).addTo(map);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18,
    pane: "labels"
  }).addTo(map);

  const panelEl = document.getElementById("panel");
  const listEl = document.getElementById("place-list");
  const detailEl = document.getElementById("place-detail");
  const countEl = document.getElementById("place-count");
  const searchEl = document.getElementById("place-search");
  const filtersEl = document.getElementById("filters");

  let places = [];
  let markers = new Map();
  let activeKind = "all";
  let activeId = null;
  let borderLayer = null;

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function visiblePlaces() {
    const query = searchEl.value.trim().toLowerCase();
    return places.filter(function (place) {
      if (activeKind !== "all" && place.kind !== activeKind) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = [place.name, place.arabic, place.region, place.summary, place.summaryAr, kinds[place.kind].label]
        .join(" ")
        .toLowerCase();
      return haystack.indexOf(query) !== -1;
    });
  }

  function narrow() {
    return window.innerWidth <= 720;
  }

  function fitPadding() {
    const panel = document.getElementById("panel");
    const height = panel ? panel.offsetHeight : 0;
    const width = panel ? panel.offsetWidth : 0;
    if (narrow()) {
      return { paddingTopLeft: [20, 20], paddingBottomRight: [20, height + 18] };
    }
    return { paddingTopLeft: [width + 28, 20], paddingBottomRight: [20, 20] };
  }

  function markerStyle(place, on) {
    const color = kinds[place.kind].color;
    return {
      radius: on ? 9 : 6.5,
      color: on ? color : "#fffdf8",
      weight: on ? 3 : 2,
      fillColor: color,
      fillOpacity: 1
    };
  }

  function popupPadding() {
    const panel = document.getElementById("panel");
    if (narrow()) {
      return {
        autoPanPaddingTopLeft: [16, 16],
        autoPanPaddingBottomRight: [16, (panel ? panel.offsetHeight : 0) + 16]
      };
    }
    return {
      autoPanPaddingTopLeft: [(panel ? panel.offsetWidth : 0) + 24, 16],
      autoPanPaddingBottomRight: [16, 16]
    };
  }

  function placeById(id) {
    return places.filter(function (item) {
      return item.id === id;
    })[0];
  }

  function countryBounds() {
    if (borderLayer) {
      return borderLayer.getBounds();
    }
    return L.latLngBounds([29.18, 34.95], [33.37, 39.3]);
  }

  function showCountry() {
    map.closePopup();
    map.invalidateSize();
    map.fitBounds(countryBounds(), fitPadding());
  }

  function visibleAnchor() {
    const size = map.getSize();
    const mapRect = map.getContainer().getBoundingClientRect();
    const panelRect = panelEl.getBoundingClientRect();
    if (narrow()) {
      const bottom = Math.min(Math.max(panelRect.top - mapRect.top, 0), size.y);
      return L.point(size.x / 2, bottom / 2);
    }
    const left = Math.min(Math.max(panelRect.right - mapRect.left, 0), size.x);
    return L.point((left + size.x) / 2, size.y / 2);
  }

  function viewForPlace(latlng, zoom) {
    const size = map.getSize();
    const anchor = visibleAnchor();
    const projected = map.project(latlng, zoom);
    return map.unproject(projected.subtract(anchor).add(size.divideBy(2)), zoom);
  }

  function focusPlace(latlng, zoom) {
    map.flyTo(viewForPlace(latlng, zoom), zoom, { duration: 0.7 });
  }

  function zoomBy(delta) {
    const place = activeId ? placeById(activeId) : null;
    const next = map.getZoom() + delta;
    if (!place) {
      if (delta > 0) {
        map.zoomIn(delta);
      } else {
        map.zoomOut(-delta);
      }
      return;
    }
    map.setView(viewForPlace(L.latLng(place.lat, place.lng), next), next);
  }

  const SelectionZoom = L.Control.Zoom.extend({
    _zoomIn: function (event) {
      if (!this._disabled && this._map._zoom < this._map.getMaxZoom()) {
        zoomBy(event.shiftKey ? 3 : 1);
      }
    },
    _zoomOut: function (event) {
      if (!this._disabled && this._map._zoom > this._map.getMinZoom()) {
        zoomBy(event.shiftKey ? -3 : -1);
      }
    }
  });
  new SelectionZoom({ position: "topright" }).addTo(map);

  function mapsHref(place) {
    const coords = place.lat + "," + place.lng;
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(coords);
  }

  function popupHtml(place) {
    const kind = kinds[place.kind];
    return (
      '<h2 class="popup-title">' +
      escapeHtml(place.name) +
      '</h2><div class="popup-ar">' +
      escapeHtml(place.arabic) +
      '</div><div class="popup-meta">' +
      escapeHtml(kind.label) +
      " · " +
      escapeHtml(place.region) +
      '</div><p class="popup-summary">' +
      escapeHtml(place.summary) +
      '</p><p class="popup-summary-ar" dir="rtl" lang="ar">' +
      escapeHtml(place.summaryAr || "") +
      "</p>"
    );
  }

  function renderDetail() {
    const place = placeById(activeId);
    if (!place) {
      detailEl.hidden = true;
      detailEl.innerHTML = "";
      panelEl.classList.remove("has-selection");
      return;
    }
    panelEl.classList.add("has-selection");
    const images = (place.images || []).slice(0, 2);
    const photos = images
      .map(function (image) {
        const credit = image.credit
          ? "<figcaption>" + escapeHtml(image.credit) + "</figcaption>"
          : "";
        return (
          "<figure><img src=\"" +
          escapeHtml(image.src) +
          '" alt="' +
          escapeHtml(image.alt || place.name) +
          '" loading="lazy">' +
          credit +
          "</figure>"
        );
      })
      .join("");
    detailEl.hidden = false;
    const sheetBody = document.getElementById("sheet-body");
    if (sheetBody) {
      sheetBody.scrollTop = 0;
    }
    const mapsUrl = mapsHref(place);
    detailEl.innerHTML =
      (photos ? '<div class="photos">' + photos + "</div>" : "") +
      '<p class="detail-en">' +
      escapeHtml(place.summary) +
      '</p><p class="detail-ar" dir="rtl" lang="ar">' +
      escapeHtml(place.summaryAr || "") +
      '</p><a class="maps-link" href="' +
      escapeHtml(mapsUrl) +
      '"' +
      (mapsUrl.indexOf("http") === 0 ? ' target="_blank" rel="noopener"' : "") +
      ">Open in Maps</a>";
  }

  detailEl.addEventListener(
    "error",
    function (event) {
      const image = event.target;
      if (!image || image.tagName !== "IMG") {
        return;
      }
      const figure = image.closest("figure");
      if (figure) {
        figure.remove();
      }
      if (!detailEl.querySelector("img")) {
        const photos = detailEl.querySelector(".photos");
        if (photos) {
          photos.remove();
        }
      }
    },
    true
  );

  function renderFilters() {
    const items = [{ id: "all", label: "All" }].concat(
      Object.keys(kinds).map(function (id) {
        return { id: id, label: kinds[id].label };
      })
    );
    filtersEl.innerHTML = items
      .map(function (item) {
        const on = item.id === activeKind;
        return (
          '<button type="button" class="chip' +
          (on ? " on" : "") +
          '" data-kind="' +
          item.id +
          '" aria-pressed="' +
          on +
          '">' +
          item.label +
          "</button>"
        );
      })
      .join("");
  }

  function renderList() {
    const shown = visiblePlaces();
    const shownIds = {};
    shown.forEach(function (place) {
      shownIds[place.id] = true;
    });

    markers.forEach(function (marker, id) {
      const place = places.filter(function (item) {
        return item.id === id;
      })[0];
      if (shownIds[id]) {
        if (!map.hasLayer(marker)) {
          marker.addTo(map);
        }
      } else if (map.hasLayer(marker)) {
        map.removeLayer(marker);
      }
      marker.setStyle(markerStyle(place, id === activeId));
    });

    countEl.textContent =
      shown.length === places.length
        ? places.length + " places"
        : shown.length + " of " + places.length;

    if (!shown.length) {
      listEl.innerHTML = '<p class="empty">No places match that search.</p>';
      return;
    }

    listEl.innerHTML = shown
      .map(function (place) {
        const kind = kinds[place.kind];
        return (
          '<button type="button" class="place' +
          (place.id === activeId ? " active" : "") +
          '" data-id="' +
          escapeHtml(place.id) +
          '">' +
          '<span class="dot" style="background:' +
          kind.color +
          '"></span><span><span class="name">' +
          escapeHtml(place.name) +
          ' <span class="ar">' +
          escapeHtml(place.arabic) +
          "</span></span><span class=\"meta\">" +
          escapeHtml(kind.label) +
          " · " +
          escapeHtml(place.region) +
          "</span></span></button>"
        );
      })
      .join("");

  }

  function selectPlace(id, fly) {
    const place = placeById(id);
    const marker = markers.get(id);
    if (!place || !marker) {
      return;
    }
    activeId = id;
    if (!map.hasLayer(marker)) {
      marker.addTo(map);
    }
    renderDetail();
    renderList();
    const padding = popupPadding();
    const popup = marker.getPopup();
    popup.options.autoPanPaddingTopLeft = padding.autoPanPaddingTopLeft;
    popup.options.autoPanPaddingBottomRight = padding.autoPanPaddingBottomRight;
    if (fly) {
      focusPlace(L.latLng(place.lat, place.lng), 13);
    }
    if (narrow()) {
      map.closePopup();
    } else {
      marker.openPopup();
    }
  }

  listEl.addEventListener("click", function (event) {
    const button = event.target.closest(".place");
    if (!button) {
      return;
    }
    selectPlace(button.getAttribute("data-id"), true);
  });

  filtersEl.addEventListener("click", function (event) {
    const button = event.target.closest(".chip");
    if (!button) {
      return;
    }
    activeKind = button.getAttribute("data-kind");
    if (activeId) {
      const selected = placeById(activeId);
      const coveredBySheet = narrow();
      const kindMismatch = selected && activeKind !== "all" && selected.kind !== activeKind;
      if (coveredBySheet || kindMismatch) {
        activeId = null;
      }
    }
    renderFilters();
    renderDetail();
    renderList();
    showCountry();
  });

  searchEl.addEventListener("input", renderList);

  fetch("/data/places.json")
    .then(function (response) {
      if (!response.ok) {
        throw new Error("places");
      }
      return response.json();
    })
    .then(function (placeData) {
      return fetch("/data/jordan-boundary.json")
        .then(function (response) {
          if (!response.ok) {
            return null;
          }
          return response.json();
        })
        .catch(function () {
          return null;
        })
        .then(function (boundary) {
          return { places: placeData.places, boundary: boundary };
        });
    })
    .then(function (results) {
      places = results.places;
      if (results.boundary) {
        borderLayer = L.geoJSON(results.boundary, {
          interactive: false,
          style: {
            color: "#f6f1e6",
            weight: 2,
            opacity: 0.95,
            fillColor: "#f6f1e6",
            fillOpacity: 0.03
          }
        }).addTo(map);
      }

      places.forEach(function (place) {
        const marker = L.circleMarker([place.lat, place.lng], markerStyle(place, false));
        marker.bindPopup(popupHtml(place), { maxWidth: 300, closeButton: true });
        marker.on("click", function () {
          activeId = place.id;
          renderDetail();
          renderList();
          if (narrow()) {
            map.closePopup();
            focusPlace(L.latLng(place.lat, place.lng), Math.max(map.getZoom(), 13));
          }
        });
        marker.addTo(map);
        markers.set(place.id, marker);
      });

      renderFilters();
      renderList();
      map.invalidateSize();
      const bounds = borderLayer
        ? borderLayer.getBounds()
        : L.latLngBounds([29.18, 34.95], [33.37, 39.3]);
      map.fitBounds(bounds, fitPadding());
      map.setMaxBounds(bounds.pad(8));
      window.addEventListener("resize", function () {
        map.invalidateSize();
      });
    })
    .catch(function () {
      countEl.textContent = "The place list did not load.";
    });
})();
