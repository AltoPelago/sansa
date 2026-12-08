export const KNOWN_OFFSET_EXAMPLES = [
  {
    "id": "offset-convert",
    "lane": "offset",
    "title": "Convert a known offset",
    "request": {
      "operation": "convert",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "value": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T10:30+01:00"
          }
        },
        "policy": {
          "destinationOffset": "+02:00"
        }
      }
    },
    "detail": "Translate the whole minute to a selected frame, retaining its original +01:00 claim."
  },
  {
    "id": "offset-cross-equal",
    "lane": "offset",
    "title": "Different frames, equal coverage",
    "request": {
      "operation": "equal",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "left": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T10:00:00+01:00"
          }
        },
        "right": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T09:00:00Z"
          }
        }
      }
    },
    "detail": "10:00 at +01:00 and 09:00 at Z cover the same coordinate. Their representations remain distinct."
  },
  {
    "id": "offset-zero-forms",
    "lane": "offset",
    "title": "Z and numeric zero",
    "request": {
      "operation": "convert",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "value": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T09:30Z"
          }
        },
        "policy": {
          "destinationOffset": "+00:00"
        }
      }
    },
    "detail": "The selected destination +00:00 stays distinct from the original Z claim."
  },
  {
    "id": "offset-reduced-month",
    "lane": "offset",
    "title": "Reduced date across midnight",
    "request": {
      "operation": "convert",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "value": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03T00:30+01:00"
          }
        },
        "policy": {
          "destinationOffset": "Z"
        }
      }
    },
    "detail": "Each March minute shifts separately to the preceding local date. Coverage is never widened to a containing month."
  },
  {
    "id": "offset-excluded-end",
    "lane": "offset",
    "title": "A minute before its excluded end",
    "request": {
      "operation": "compare",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "left": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T09:00Z"
          }
        },
        "right": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T10:01:00+01:00"
          }
        }
      }
    },
    "detail": "Whole-set chronology respects the minute\u2019s excluded ending point across offsets."
  },
  {
    "id": "offset-unknown",
    "lane": "offset",
    "title": "Unknown offset is deferred",
    "request": {
      "operation": "convert",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "value": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T09:30-00:00"
          }
        },
        "policy": {
          "destinationOffset": "Z"
        }
      }
    },
    "detail": "Unknown -00:00 is preserved at admission and rejected by this known-offset profile."
  },
  {
    "id": "offset-context",
    "lane": "offset",
    "title": "Temporal context needs a resolver",
    "request": {
      "operation": "convert",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "value": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "2024-03-01T09:30+01:00&Europe/Paris"
          }
        },
        "policy": {
          "destinationOffset": "Z"
        }
      }
    },
    "detail": "The coordinate profile rejects additional & contexts instead of dropping their claims."
  },
  {
    "id": "offset-domain",
    "lane": "offset",
    "title": "Conversion can leave the domain",
    "request": {
      "operation": "convert",
      "input": {
        "context": {
          "profile": "aeonic.operations.temporal.known-offset.v1"
        },
        "value": {
          "temporal": {
            "category": "knownOffsetDateTime",
            "value": "0001-01-01T00:30:00+01:00"
          }
        },
        "policy": {
          "destinationOffset": "Z"
        }
      }
    },
    "detail": "This admitted value can participate in relations, but conversion to Z would require an out-of-domain stored date."
  }
];
