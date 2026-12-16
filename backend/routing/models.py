from django.db import models

# RouteGuard primarily operates statelessly with Django cache for routing,
# geocoding, and Open-Meteo weather responses. Database models can be added
# here if persistent trip history or fleet audit logs are enabled later.
