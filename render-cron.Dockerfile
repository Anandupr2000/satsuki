# Tiny image for the Render cron job: it only calls the app's scheduler endpoint.
FROM curlimages/curl:8.10.1
CMD ["sh", "-c", "curl --fail --silent --show-error --max-time 55 --retry 2 --retry-delay 3 -X POST -H \"Authorization: Bearer ${CRON_SECRET}\" \"${APP_URL}/store/cron/expire-orders\" > /dev/null && echo scheduler ok"]
